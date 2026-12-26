export const creatorFooter = {
  footerText:'صنع بحب من فريق سمرة',
  footerWhatsApp:'',
  footerLinkedIn:'',
  footerAvatar:'',
};

export function whatsAppNumber(value:string){
  return value.trim().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-0x660))
    .replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-0x6f0)).replace(/[\s()-]/g,'').replace(/^\+|^00/,'');
}

export function linkedInProfile(value:string){
  try{
    const url=new URL(value);
    return url.protocol==='https:'&&['www.linkedin.com','linkedin.com'].includes(url.hostname)&&
      !url.port&&!url.username&&!url.password&&/^\/in\/[^/]+\/?$/.test(url.pathname);
  }catch{return false;}
}
