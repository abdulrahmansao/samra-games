// Normalize spelling and typography, but retain value-changing symbols in numeric answers.
export function answerKey(text:string):string{
    return text.normalize('NFKC').toLowerCase()
        .replace(/[\p{M}ـ\u061c\u200e\u200f]/gu,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي')
        .replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-0x660)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-0x6f0))
        .replace(/٫/g,'.').replace(/٬/g,'').replace(/−/g,'-').replace(/٪/g,'%')
        .replace(/(?<!\d)\.|\.(?!\d)/gu,' ')
        .replace(/[^\p{L}\p{N}.+*/=<>^×÷%#-]+/gu,' ').trim();
}
export function answersMatch(submitted:string,expected:string):boolean{
    const key=answerKey(submitted);
    return key.length>0&&key===answerKey(expected);
}
