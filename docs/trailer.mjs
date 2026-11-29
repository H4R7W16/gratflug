import {t} from './i18n.mjs';
import {loadTrailer} from './trailer-source.mjs';

const video=document.querySelector('video');
loadTrailer(video,video.getAttribute('src'));

const copy=document.querySelector('#copy-link');
const status=document.querySelector('#copy-status');
if(navigator.clipboard?.writeText){
  copy.hidden=false;
  copy.addEventListener('click',async()=>{
    try {
      await navigator.clipboard.writeText(location.href);
      status.textContent=t('Trailer-Link kopiert.');
    } catch {
      status.textContent=t('Kopiere den Link aus der Adressleiste.');
    }
  });
}
