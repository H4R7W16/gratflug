import {english} from './english.mjs';

export function selectLanguage(preferences){
  for(const preference of preferences){
    const language=preference?.split('-')[0].toLowerCase();
    if(language==='de'||language==='en')return language;
  }
  return 'en';
}

const storageKey='gratflug.language';
const inBrowser=typeof document!=='undefined' && typeof location!=='undefined';
const requested=inBrowser?new URLSearchParams(location.search).get('lang'):null;
function storedLanguage(){
  try{return localStorage.getItem(storageKey);}
  catch{return null;}
}

export const language=inBrowser
  ? selectLanguage(requested==='auto' ? navigator.languages??[navigator.language] : [requested,storedLanguage(),...(navigator.languages??[navigator.language])])
  : 'de';

export function t(message,...values){
  const translated=language==='en' && Object.hasOwn(english,message) ? english[message] : message;
  return values.length ? translated.replace(/\{(\d+)\}/g,(_,index)=>values[Number(index)]) : translated;
}

function translateDocument(){
  document.documentElement.lang=language;
  if(language==='en'){
    const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){
      const node=walker.currentNode;
      if(node.parentElement?.closest('script,style'))continue;
      const section=node.parentElement?.closest('[lang]');
      if(section&&section!==document.documentElement)continue;
      const text=node.data.trim();
      const translation=t(text);
      if(translation!==text)node.data=node.data.replace(text,translation);
    }
    for(const el of document.querySelectorAll('[title],[aria-label],[alt],meta[name="description"]')){
      if(el.closest('[lang]') && el.closest('[lang]')!==document.documentElement)continue;
      for(const key of ['title','aria-label','alt','content']){
        if(el.hasAttribute(key))el.setAttribute(key,t(el.getAttribute(key)));
      }
    }
    document.title=t(document.title);
  }
  for(const block of document.querySelectorAll('[data-language]')){
    block.hidden=block.dataset.language!==language;
  }
  for(const link of document.querySelectorAll('a[data-choose-language]')){
    const chosen=link.dataset.chooseLanguage;
    const url=new URL(location.href);
    url.searchParams.set('lang',chosen);
    link.href=url.href;
    if((requested??storedLanguage()??'auto')===chosen)link.setAttribute('aria-current','true');
    link.addEventListener('click',()=>{
      try{
        if(chosen==='auto')localStorage.removeItem(storageKey);
        else localStorage.setItem(storageKey,chosen);
      }catch{}
    });
  }
  // Preserve an explicit language in same-site navigation, including when
  // browser storage is unavailable. Leave jump links at their current URL.
  if(requested==='en'||requested==='de'||requested==='auto'){
    document.addEventListener('click',event=>{
      const link=event.target.closest?.('a[href]');
      const href=link?.getAttribute('href');
      if(!href||href.startsWith('#')||link.hasAttribute('data-choose-language'))return;
      const url=new URL(href,location.href);
      if(url.origin!==location.origin||!['http:','https:'].includes(url.protocol)||!/\/$|\.html$/.test(url.pathname))return;
      url.searchParams.set('lang',requested);
      link.href=url.href;
    });
  }
}
if(inBrowser)translateDocument();
