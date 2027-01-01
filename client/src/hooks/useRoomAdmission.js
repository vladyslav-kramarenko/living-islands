import { useEffect, useRef, useState } from 'react';
import { loadTurnstile, roomAdmissionConfig } from '../lib/room-admission-client.js';

/** Only the create form loads the challenge script. A failed/expired token
 * never enables submission, and every submitted token is discarded. */
export function useRoomAdmission(offline,language) {
  const [config,setConfig]=useState(null);
  const [token,setToken]=useState(null);
  const [failed,setFailed]=useState(false);
  const [revision,setRevision]=useState(0);
  const container=useRef(null),widget=useRef(null);
  useEffect(()=>{
    let active=true;
    setConfig(null);setToken(null);setFailed(false);
    if(!offline)roomAdmissionConfig().then(value=>{
      if(active)setConfig(value);
    }).catch(()=>{if(active)setFailed(true);});
    return ()=>{active=false;};
  },[offline,revision]);
  useEffect(()=>{
    if(!config?.required)return;
    let active=true;
    setToken(null);
    loadTurnstile().then(api=>{
      if(!active||!container.current)return;
      widget.current=api.render(container.current,{
        sitekey:config.siteKey,action:'create_room',theme:'auto',
        language,appearance:'interaction-only',
        size:container.current.clientWidth<300?'compact':'flexible',
        callback:value=>{if(active){setFailed(false);setToken(value);}},
        'expired-callback':()=>{if(active)setToken(null);},
        'error-callback':()=>{if(active){setToken(null);setFailed(true);}},
        'timeout-callback':()=>{if(active){setToken(null);setFailed(true);}},
      });
    }).catch(()=>{if(active)setFailed(true);});
    return ()=>{
      active=false;
      if(widget.current!==null)try{window.turnstile?.remove(widget.current);}catch{}
      widget.current=null;
    };
  },[config,language]);
  function retry(){setToken(null);setFailed(false);setRevision(v=>v+1);}
  function reset(){
    setToken(null);
    if(widget.current!==null)try{window.turnstile?.reset(widget.current);}catch{retry();}
  }
  return {config,token,failed,container,retry,reset,ready:!offline&&!failed&&!!config&&(!config.required||!!token)};
}
