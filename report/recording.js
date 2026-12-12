export function connectRecording(ask){
  const get=id=>document.getElementById('mic-'+id);
  const start=get('start'), stop=get('stop'), download=get('download'), discard=get('discard'), status=get('state'), playback=get('play');
  let session=null, finished=null, url=null, opening=false;
  const limit=10*60*1000;
  const type=()=>['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t));
  function draw(){start.disabled=opening||!!session;stop.disabled=!session;download.disabled=discard.disabled=!finished||!!session||opening;playback.hidden=!finished;}
  function clear(){playback.pause();playback.removeAttribute('src');playback.load();if(url)URL.revokeObjectURL(url);url=null;finished=null;draw();}
  function cleanup(s){clearTimeout(s.timer);s.stream.getTracks().forEach(t=>t.stop());if(session===s)session=null;draw();}
  async function open(){
    if(opening||session)return;
    if(!globalThis.MediaRecorder||!navigator.mediaDevices?.getUserMedia){status.textContent='Microphone recording is unavailable here. Open the studio using localhost in a supported browser.';return;}
    opening=true;draw();status.textContent='Waiting for microphone permission…';
    let stream;
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(!opening){stream.getTracks().forEach(t=>t.stop());return;}
      const preferred=type();const recorder=preferred?new MediaRecorder(stream,{mimeType:preferred}):new MediaRecorder(stream);
      const s={recorder,stream,chunks:[],timer:0,discard:false};
      recorder.ondataavailable=e=>{if(e.data?.size)s.chunks.push(e.data);};
      recorder.onstop=()=>{
        cleanup(s);
        if(s.discard)return;
        const mime=recorder.mimeType||s.chunks[0]?.type||'audio/webm';
        const blob=new Blob(s.chunks,{type:mime});
        if(!blob.size){status.textContent='No audio was captured.';return;}
        clear();finished=blob;url=URL.createObjectURL(finished);playback.src=url;draw();status.textContent='Recording ready to play or download.';
      };
      recorder.onerror=()=>{s.discard=true;cleanup(s);status.textContent='Recording stopped because the microphone became unavailable.';};
      playback.pause();recorder.start();session=s;s.timer=setTimeout(()=>{if(recorder.state==='recording')recorder.stop();},limit);
      status.textContent='Recording audio locally (up to 10 minutes).';
    }catch(e){stream?.getTracks().forEach(t=>t.stop());status.textContent=e?.name==='NotAllowedError'?'Microphone access was blocked. You can still use the rehearsal timer.':'Could not record audio. Check the microphone and try again.';}
    finally{opening=false;draw();}
  }
  start.onclick=()=>finished?ask('Replace this recording if the new take succeeds?',open):open();
  stop.onclick=()=>{if(session?.recorder.state==='recording'){session.recorder.stop();status.textContent='Preparing recording…';}};
  discard.onclick=()=>ask('Discard this recording?',()=>{clear();status.textContent='Recording discarded.';});
  download.onclick=()=>{
    if(!finished||!url)return;
    const suffix=finished.type.includes('mp4')?'m4a':finished.type.includes('ogg')?'ogg':'webm';
    const a=document.createElement('a');a.href=url;a.download='pitch-take.'+suffix;document.body.append(a);a.click();a.remove();
  };
  addEventListener('pagehide',()=>{opening=false;if(session){const s=session;s.discard=true;if(s.recorder.state==='recording')s.recorder.stop();cleanup(s);}clear();status.textContent='No recording yet.';});
  draw();
}
