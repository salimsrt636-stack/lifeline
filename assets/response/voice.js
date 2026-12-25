(() => {
  const $=id=>document.getElementById(id);
  const languages={
    "en-IN":["Start microphone","Fill form","O positive, two units, within three hours, at City Clinic, in Hyderabad","Check every field before sending. Your browser may process speech online. Leave out private details.","Listening…","Speech unavailable. Please type instead.","Updated fields"],
    "hi-IN":["बोलें","फ़ॉर्म भरें","ओ पॉजिटिव, दो यूनिट, तीन घंटे, स्थान सिटी क्लिनिक, शहर हैदराबाद","भेजने से पहले सभी जानकारी जाँचें। ब्राउज़र आवाज़ ऑनलाइन संसाधित कर सकता है। निजी जानकारी न बोलें।","सुन रहे हैं…","कृपया टाइप करें।","बदले हुए फ़ील्ड"],
    "te-IN":["మాట్లాడండి","ఫారం నింపండి","ఓ పాజిటివ్, రెండు యూనిట్లు, మూడు గంటలు, స్థలం సిటీ క్లినిక్, నగరం హైదరాబాద్","పంపే ముందు వివరాలు చూసుకోండి. బ్రౌజర్ మీ మాటలను ఆన్‌లైన్‌లో ప్రాసెస్ చేయవచ్చు. వ్యక్తిగత వివరాలు చెప్పవద్దు.","వింటున్నాం…","దయచేసి టైప్ చేయండి.","మారిన వివరాలు"]
  };
  const numbers=["one|एक|ఒకటి|ఒక","two|दो|రెండు","three|तीन|మూడు","four|चार|నాలుగు","five|पांच|पाँच|ఐదు","six|छह|ఆరు","seven|सात|ఏడు","eight|आठ|ఎనిమిది","nine|नौ|తొమ్మిది","ten|दस|పది","eleven|ग्यारह|పదకొండు","twelve|बारह|పన్నెండు"];
  function parse(text){
    const out={};
    let s=text.normalize("NFC").replace(/[०-९౦-౯]/g,n=>String(n.charCodeAt(0)-(n.charCodeAt(0)>=0x0c66?0x0c66:0x0966)));
    numbers.forEach((n,i)=>s=s.replace(new RegExp("(^|[\\s,])(?:"+n+")(?=\\s|$)","giu"),"$1"+(i+1)));
    const match=s.match(/(?:^|[\s,])(a\s*b|ए\s*बी|ఏ\s*బి|a|b|o|ए|बी|ओ|ఏ|బి|ఓ)\s*(positive|negative|plus|minus|पॉजिटिव|पॉज़िटिव|नेगेटिव|प्लस|माइनस|పాజిటివ్|నెగటివ్|ప్లస్|మైనస్|[+-])/iu);
    if(match){
      const type=match[1].replace(/\s/g,"").toUpperCase();
      out.Blood=({"एबी":"AB","ए":"A","बी":"B","ओ":"O","ఏబి":"AB","ఏ":"A","బి":"B","ఓ":"O"}[type]||type)+
        (/negative|minus|नेगेटिव|माइनस|నెగటివ్|మైనస్|-/i.test(match[2])?"-":"+");
    }
    const units=s.match(/(?:^|[\s,])(\d+)\s*(?:units?\b|यूनिट|యూనిట)/i);
    const hours=s.match(/(?:^|[\s,])(\d+)\s*(?:hours?\b|hrs?\b|घंट|గంట)/i);
    if(units&&+units[1]>=1&&+units[1]<=20)out.Units=units[1];
    if(hours&&+hours[1]>=1&&+hours[1]<=24)out.Urgency=hours[1];
    const facility=s.match(/(?:^|[\s,])(?:at|स्थान|स्थल|స్థలం)\s+(.+?)(?=,|।|\.| (?:in|within|city|शहर|నగరం) |$)/i);
    const city=s.match(/(?:^|[\s,])(?:in|city:|शहर|నగరం)\s+(.+?)(?=,|।|\.| within |$)/i);
    if(facility)out.Location=facility[1].trim();
    if(city&&!/^\d/.test(city[1]))out.City=city[1].trim();
    return out;
  }
  let recognition;
  const lang=()=>languages[$("voiceLang").value];
  const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
  function reset(){
    recognition?.abort();
    const t=lang();
    $("listen").textContent=t[0];$("parseSOS").textContent=t[1];
    $("voiceHint").textContent=t[3];$("transcript").placeholder=t[2];
    $("listen").disabled=!Speech;$("voiceStatus").textContent=Speech?"":t[5];
  }
  $("voiceLang").onchange=reset;
  reset();
  $("listen").onclick=()=>{
    if(recognition){recognition.stop();return;}
    const r=recognition=new Speech();
    r.lang=$("voiceLang").value;
    r.onresult=e=>{$("transcript").value=e.results[0][0].transcript;$("voiceStatus").textContent=lang()[3];};
    r.onerror=()=>{$("voiceStatus").textContent=lang()[5];};
    r.onend=()=>{recognition=null;$("listen").textContent=lang()[0];};
    try{r.start();$("listen").textContent="■ Stop";$("voiceStatus").textContent=lang()[4];}
    catch{recognition=null;$("voiceStatus").textContent=lang()[5];}
  };
  $("parseSOS").onclick=()=>{
    const fields=parse($("transcript").value);
    for(const [name,value] of Object.entries(fields)){
      const target=$("request"+name);
      if(name==="Urgency"&&![...target.options].some(o=>o.value===value))
        target.add(new Option(value+" hours",value));
      target.value=value;
    }
    $("voiceStatus").textContent=lang()[6]+" · "+(Object.keys(fields).join(", ")||"0")+". "+lang()[3];
  };
  function clear(){recognition?.abort();$("transcript").value="";$("voiceStatus").textContent="";}
  $("sosForm").addEventListener("reset",clear);
  window.addEventListener("pagehide",clear);
  window.addEventListener("hashchange",()=>recognition?.abort());
})();
