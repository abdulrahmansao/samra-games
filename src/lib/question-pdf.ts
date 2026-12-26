import type {PDFDocumentProxy} from 'pdfjs-dist';
export async function openQuestionPdf(file:File):Promise<PDFDocumentProxy>{
  if(file.size>20*1024*1024)throw new Error('الحد الأقصى للملف ٢٠ ميجابايت.');
  const data=new Uint8Array(await file.arrayBuffer());
  if(!new TextDecoder().decode(data.slice(0,1024)).includes('%PDF-'))throw new Error('اختر ملف PDF صالحًا.');
  const [pdfjs,worker]=await Promise.all([import('pdfjs-dist'),import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc=worker.default;
  const task=pdfjs.getDocument({data,useSystemFonts:true});
  try{return await task.promise;}catch{await task.destroy();throw new Error('تعذّرت قراءة PDF. تأكد أنه صالح وغير محمي بكلمة مرور.');}
}
export async function extractQuestionPages(pdf:PDFDocumentProxy,from:number,to:number){
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<1||to<from||to>pdf.numPages||to-from>=30)throw new Error('اختر نطاقًا صحيحًا حتى ٣٠ صفحة في كل دفعة.');
  const parts:string[]=[];let size=0;
  for(let page=from;page<=to;page++){
    const doc=await pdf.getPage(page);
    try{const content=await doc.getTextContent();const text=content.items.map(item=>'str' in item?item.str+(item.hasEOL?'\n':' '):'').join('').trim();
      const part=`[صفحة ${page}]\n${text}`;size+=part.length;if(size>59000)throw new Error('النص طويل لهذه الدفعة. حدّد صفحات أقل.');parts.push(part);
    }finally{doc.cleanup();}
  }
  const text=parts.join('\n\n');
  if(text.replace(/\[صفحة \d+\]/g,'').trim().length<100)throw new Error('هذه الصفحات صور أو لا تحتوي نصًا كافيًا. استخدم نسخة PDF بنص قابل للتحديد أو الصق النص بعد تحويله.');
  return text;
}
