import {describe,expect,it,vi} from 'vitest';
import type {PDFDocumentProxy} from 'pdfjs-dist';
import {extractQuestionPages} from './question-pdf';
function document(text:string,pages=50){const cleanup=vi.fn();return {doc:{numPages:pages,getPage:vi.fn(async()=>({getTextContent:async()=>({items:[{str:text,hasEOL:true}]}),cleanup}))} as unknown as PDFDocumentProxy,cleanup};}
describe('PDF excerpt extraction',()=>{
 it('reads only chosen pages and preserves source page markers',async()=>{const {doc,cleanup}=document('محتوى عربي عن تاريخ المملكة العربية السعودية ومراحل تأسيسها. '.repeat(3));const text=await extractQuestionPages(doc,4,5);expect(doc.getPage).toHaveBeenNthCalledWith(1,4);expect(doc.getPage).toHaveBeenNthCalledWith(2,5);expect(text).toContain('[صفحة 4]');expect(text).toContain('[صفحة 5]');expect(cleanup).toHaveBeenCalledTimes(2);});
 it('rejects scans and oversized ranges instead of generating from empty/truncated content',async()=>{await expect(extractQuestionPages(document('').doc,1,2)).rejects.toThrow('صور');await expect(extractQuestionPages(document('نص').doc,1,31)).rejects.toThrow('٣٠');await expect(extractQuestionPages(document('أ'.repeat(60000)).doc,1,1)).rejects.toThrow('طويل');});
});
