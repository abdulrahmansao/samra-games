/** Server-only encryption for owner-managed gateway credentials. Never import into browser code. */
import { AccountError } from '@/lib/accounts';
import type { PaymentEnvironment } from '@/lib/payment-types';
import { paymentEncryptionSecret, streamPayProviderSettings } from './env';

interface CredentialContext {
  id:string; provider:'streampay'; environment:PaymentEnvironment; method_preferences:Record<string,unknown>;
}
export interface GatewayCredentials {apiKey?:string;apiSecret?:string;webhookSecret?:string}
export interface EncryptedGatewayCredentials {
  version:1; algorithm:'AES-256-GCM'; iv:string; ciphertext:string; savedAt:number;
}
export interface CredentialStorageStatus {
  source:'dashboard'|'environment'|'none'; encryptionReady:boolean; healthy:boolean; savedAt:number|null;
}
const encoder=new TextEncoder();
const MAX_CIPHERTEXT_BYTES=12_288;
const failure=()=>new AccountError(503,'تعذّر فتح بيانات الدفع المحفوظة. راجع مفتاح التشفير في إعدادات الخادم.');
const invalidInput=()=>new AccountError(400,'بيانات الربط غير صحيحة. أعد نسخ المفاتيح من مزود الدفع.');

/** One external 256-bit key protects both environments; each row is cryptographically bound below. */
export function encryptionConfigured():boolean {
  const v=paymentEncryptionSecret()??'';
  return /^[0-9a-f]{64}$/i.test(v)||(v.length>=64&&/^[A-Za-z0-9_-]+$/.test(v)&&new Set(v).size>=16);
}
async function encryptionKey():Promise<CryptoKey> {
  const value=paymentEncryptionSecret();
  if(!value||!encryptionConfigured())throw failure();
  // Hex keys are used as-is; other long random keys are stretched to 256 bits with SHA-256.
  const bytes=/^[0-9a-f]{64}$/i.test(value)?Uint8Array.from(value.match(/../g)!,part=>Number.parseInt(part,16)):new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
  try {return await crypto.subtle.importKey('raw',bytes,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
  finally {bytes.fill(0);}
}
function encode(bytes:Uint8Array):string {return btoa(Array.from(bytes,byte=>String.fromCharCode(byte)).join(''));}
function decode(value:unknown,min:number,max:number):Uint8Array<ArrayBuffer> {
  if(typeof value!=='string'||value.length>Math.ceil(max/3)*4||value.length%4!==0||!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value))throw failure();
  let raw:string;
  try {raw=atob(value);}catch{throw failure();}
  if(raw.length<min||raw.length>max)throw failure();
  const bytes=Uint8Array.from(raw,char=>char.charCodeAt(0));
  // Reject alternate/non-canonical encodings rather than silently accepting malformed storage.
  if(encode(bytes)!==value)throw failure();
  return bytes;
}
function envelope(value:unknown):EncryptedGatewayCredentials {
  if(!value||typeof value!=='object'||Array.isArray(value))throw failure();
  const row=value as Record<string,unknown>;
  if(Object.keys(row).sort().join(',')!=='algorithm,ciphertext,iv,savedAt,version'||row.version!==1||row.algorithm!=='AES-256-GCM'
    ||!Number.isSafeInteger(row.savedAt)||Number(row.savedAt)<=0||typeof row.iv!=='string'||typeof row.ciphertext!=='string')throw failure();
  return row as unknown as EncryptedGatewayCredentials;
}
function contextBytes(gateway:CredentialContext,savedAt:number):Uint8Array<ArrayBuffer> {
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(gateway.id)
    ||gateway.provider!=='streampay'||!['live','test'].includes(gateway.environment))throw failure();
  return encoder.encode(JSON.stringify(['samra-payment-credentials',1,'AES-256-GCM',gateway.provider,gateway.id.toLowerCase(),gateway.environment,savedAt]));
}
function credentials(value:unknown):GatewayCredentials {
  if(!value||typeof value!=='object'||Array.isArray(value))throw invalidInput();
  const row=value as Record<string,unknown>;
  if(Object.keys(row).some(key=>!['apiKey','apiSecret','webhookSecret'].includes(key)))throw invalidInput();
  for(const [key,max] of [['apiKey',2048],['apiSecret',2048],['webhookSecret',4096]] as const){
    const text=row[key];
    if(key==='webhookSecret'&&text===undefined)continue;
    if(typeof text!=='string'||text.length===0||text.length>max||text.trim()!==text||/[\x00-\x20\x7f]/.test(text)||(key==='apiKey'&&text.includes(':')))throw invalidInput();
  }
  return {apiKey:row.apiKey as string,apiSecret:row.apiSecret as string,...(typeof row.webhookSecret==='string'?{webhookSecret:row.webhookSecret}:{})};
}
export function hasStoredCredentials(gateway:CredentialContext):boolean {
  const preferences=gateway.method_preferences;
  return !!preferences&&typeof preferences==='object'&&Object.prototype.hasOwnProperty.call(preferences,'credentials');
}
export async function encryptGatewayCredentials(gateway:CredentialContext,input:GatewayCredentials,savedAt=Date.now()):Promise<EncryptedGatewayCredentials> {
  if(!Number.isSafeInteger(savedAt)||savedAt<=0)throw invalidInput();
  const plaintext=encoder.encode(JSON.stringify(credentials(input))),iv=crypto.getRandomValues(new Uint8Array(12));
  if(plaintext.byteLength>MAX_CIPHERTEXT_BYTES-16){plaintext.fill(0);throw invalidInput();}
  try {
    const key=await encryptionKey();
    const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:contextBytes(gateway,savedAt),tagLength:128},key,plaintext);
    return {version:1,algorithm:'AES-256-GCM',iv:encode(iv),ciphertext:encode(new Uint8Array(encrypted)),savedAt};
  }catch(error){if(error instanceof AccountError)throw error;throw failure();}
  finally {plaintext.fill(0);}
}
/** Environment fallback exists only before a dashboard envelope is saved. Corruption never enables it. */
export async function resolveGatewayCredentials(gateway:CredentialContext):Promise<GatewayCredentials> {
  if(!hasStoredCredentials(gateway))return streamPayProviderSettings(gateway.environment);
  let plaintext:Uint8Array<ArrayBuffer>|undefined;
  try {
    const saved=envelope(gateway.method_preferences.credentials),iv=decode(saved.iv,12,12),encrypted=decode(saved.ciphertext,17,MAX_CIPHERTEXT_BYTES);
    const key=await encryptionKey();
    const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:contextBytes(gateway,saved.savedAt),tagLength:128},key,encrypted);
    plaintext=new Uint8Array(raw);
    return credentials(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plaintext)));
  }catch{throw failure();}
  finally {plaintext?.fill(0);}
}
/** Public metadata contains neither secret values nor hashes, prefixes, lengths or encrypted blobs. */
export async function credentialStorageStatus(gateway:CredentialContext):Promise<CredentialStorageStatus> {
  const encryptionReady=encryptionConfigured();
  if(!hasStoredCredentials(gateway)){
    const values=streamPayProviderSettings(gateway.environment);
    return {source:values.apiKey||values.apiSecret||values.webhookSecret?'environment':'none',encryptionReady,healthy:true,savedAt:null};
  }
  try {
    const saved=envelope(gateway.method_preferences.credentials);
    await resolveGatewayCredentials(gateway);
    return {source:'dashboard',encryptionReady,healthy:true,savedAt:saved.savedAt};
  }catch{return {source:'dashboard',encryptionReady,healthy:false,savedAt:null};}
}
