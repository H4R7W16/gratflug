const siteOrigin='https://gratflug.h4r7w16.chatgpt.site';
const seekableTrailer='https://h4r7w16.github.io/gratflug/medien/gratflug-trailer.mp4';

export function loadTrailer(video,localPath){
  const local=new URL(localPath,document.baseURI).href;
  // The static Sites host serves whole files. Pages supports seeking on demand.
  if(location.origin===siteOrigin){
    video.addEventListener('error',()=>{video.src=local;},{once:true});
    video.src=seekableTrailer;
  }else{
    video.src=local;
  }
}
