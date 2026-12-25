(() => {
  const $ = id => document.getElementById(id);
  const cfg = window.LIFELINE_SUPABASE_CONFIG;
  const db = cfg?.url && cfg?.anonKey && window.supabase?.createClient(cfg.url,cfg.anonKey);
  window.LifelineUI?.connect(db);
  const groups = ["A+","A-","B+","B-","AB+","AB-","O+","O-"];
  const params = new URLSearchParams(location.search);
  const status = text => $("centreStatus").textContent = text;
  const esc = text => String(text ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const get = async query => {
    const {data,error} = await query;
    if (error) throw error;
    return data;
  };
  const rpc = (name,args={}) => get(db.rpc(name,args));
  async function listings(table,fields) {
    const rows = [];
    for(let start=0;;start+=500){
      const batch = await get(db.from(table).select(fields).order("id").range(start,start+499));
      rows.push(...batch);
      if(batch.length<500)return rows;
    }
  }
  const needLogin = section => {
    $("centreStatus").innerHTML = `<a class="btn btn-primary btn-small" href="index.html?next=${section}#login">Sign in to continue</a>`;
  };
  let tab, session, revision=0;
  for(const group of groups)$("requestBlood").add(new Option(group,group));
  $("sosForm").onsubmit = async event => {
    event.preventDefault();
    if(!session){needLogin("sos");return;}
    if($("sendSOS").disabled)return;
    const review = `Publish an emergency request for ${$("requestUnits").value} unit(s) of ${$("requestBlood").value} at ${$("requestLocation").value}, ${$("requestCity").value}, within ${$("requestUrgency").value} hour(s) and alert matching donors?`;
    if(!confirm(review))return;
    $("sendSOS").disabled=true;
    $("sosResult").textContent="Publishing…";
    try {
      const result=await saveBloodRequest(db,$("sosForm"),null,id=>{
        $("sosResult").innerHTML=`Request published. Checking email alerts… <a href="dashboard.html#owned">Track offers</a> · <a href="response.html?pin=${encodeURIComponent(id)}#map">Add a public hospital pin</a>`;
      });
      $("sosForm").reset();
      $("sosResult").firstChild.textContent=result+" ";
    } catch(error){$("sosResult").textContent=error.message;}
    finally{$("sendSOS").disabled=false;}
  };

  // The assistant only produces internal links. It never submits a form.
  function answer(text) {
    const q=text.toLowerCase();
    const blood=q.match(/\b(ab|o|a|b)\s*(\+|-|positive|negative)/);
    const group=blood ? blood[1].toUpperCase()+(["+","positive"].includes(blood[2])?"+":"-") : "";
    if(/eligib|symptom|medication|diagnos|can i donate|safe to/.test(q))return ["A hospital or blood bank must answer medical and eligibility questions.","nearby.html","Find a facility"];
    if(/register|sign up|become/.test(q))return ["Sign in or create an account, then choose Register as donor in your profile.","index.html#profile","Open profile"];
    if(/my request|active request|offers|history|notification/.test(q))return ["Check incoming offers and request status in your dashboard.","dashboard.html#owned","My dashboard"];
    if(/hospital|blood bank|facilit/.test(q))return ["Use Find near me to search within 15 km. Call the facility to confirm services.","nearby.html","Nearby facilities"];
    if(/sos|emergency|urgent/.test(q))return ["Contact local emergency services directly. You can also publish a time-limited donor request.","response.html#sos","Open SOS"];
    if(/request|publish|post/.test(q))return ["Enter the group, location, units and deadline. Keep private details out of the public notes.","requests.html#requestFormSection","Create a request"];
    if(/donor|match/.test(q)||group)return [`Select the recipient group${group?" ("+group+")":""}, then choose Use my location or enter a city. The hospital must confirm suitability.`,"smart-match.html"+(group?"?group="+encodeURIComponent(group):""),"Find potential matches"];
    if(/map|track|journey/.test(q))return ["View hospital pins and approximate donor areas. Private journeys are available after an offer is accepted.","response.html#map","Open map"];
    if(/demand|stats|analytics/.test(q))return ["See recent community requests and trends.","response.html#insights","Explore demand"];
    return ["I can help with requests, donors, facilities, maps and your dashboard.","dashboard.html","Dashboard"];
  }
  function ask(text){
    const [reply,url,label]=answer(text);
    $("conversation").innerHTML=`<strong>${esc(text)}</strong><p>${esc(reply)}</p><a href="${esc(url)}">${esc(label)} →</a>`;
    $("question").value="";
  }
  $("examples").onclick=e=>{if(e.target.matches("button"))ask(e.target.textContent);};
  $("ask").onsubmit=e=>{e.preventDefault();ask($("question").value.trim());};

  // Aggregate analytics, keeping private contacts and donation locations out of the browser.
  const bar = (label,n,max,green=false) => `<div class="demand-bar"><span>${esc(label)}</span><i class="${green?"green-bar":""}" style="width:${100*n/Math.max(1,max)}%"></i><b>${n}</b></div>`;
  const area = city => String(city||"Unknown").split(",")[0].trim().toLowerCase();
  async function demand(){
    const [data,requests,donors]=await Promise.all([
      rpc("demand_summary"),listings("open_blood_requests","id,city,blood_group,units,emergency,needed_by"),
      listings("public_donors","id,city,blood_group,available")
    ]);
    $("indicators").innerHTML=[["Requests",data.total],["Fulfilled",data.total?Math.round(100*data.fulfilled/data.total)+"%":"—"],
      ["Avg. first offer",data.minutes==null?"—":data.minutes+" min"],["Open now",requests.length]]
      .map(([label,n])=>`<div><small>${label}</small><strong>${n}</strong></div>`).join("");
    const peak=Math.max(1,...Object.values(data.groups));
    $("groups").innerHTML=groups.map(g=>bar(g,data.groups[g]||0,peak)).join("");
    const max=Math.max(1,...data.months.flatMap(m=>[m.requests,m.donations]));
    $("trend").innerHTML=data.months.map(m=>bar(m.label,m.requests,max)+bar("Donations",m.donations,max,true)).join("");
    const cities=new Map();
    for(const r of requests){
      const key=area(r.city);
      if(!cities.has(key))cities.set(key,{urgent:{},open:{},available:{}});
      const c=cities.get(key),g=r.blood_group;
      c.open[g]=(c.open[g]||0)+1;
      if(r.emergency||Date.parse(r.needed_by)-Date.now()<=7200000)c.urgent[g]=(c.urgent[g]||0)+r.units;
    }
    for(const d of donors){
      const c=cities.get(area(d.city));
      if(c&&d.available)c.available[d.blood_group]=(c.available[d.blood_group]||0)+1;
    }
    const highest=Math.max(1,...[...cities.values()].flatMap(c=>Object.values(c.urgent)));
    $("heat").innerHTML=cities.size?`<table><thead><tr><th>City</th>${groups.map(g=>"<th>"+g+"</th>").join("")}<th>Fewer profiles than requests</th></tr></thead><tbody>`+
      [...cities].map(([city,c])=>`<tr><th>${esc(city)}</th>${groups.map(g=>`<td style="background:rgba(200,34,60,${.6*(c.urgent[g]||0)/highest})">${c.urgent[g]||0}</td>`).join("")}<td>${groups.filter(g=>c.open[g]>(c.available[g]||0)).join(", ")||"—"}</td></tr>`).join("")+"</tbody></table>":"No open requests.";
    status("Updated "+new Date().toLocaleTimeString());
  }
  $("reloadDemand").onclick=()=>demand().catch(e=>status(e.message));

  const colors={"Donor area":"#008067","SOS hospital":"#cf243e","Hospital":"#2662c5","Blood bank":"#8b40b9","Journey":"#de7600"};
  const createMap = id => {
    const map=L.map(id,{scrollWheelZoom:false}).setView([21,79],5);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,
      attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(map);
    return map;
  };
  const marker = (layer,type,point,html) => L.circleMarker(point,{radius:9,color:"#fff",weight:2,
      fillColor:colors[type],fillOpacity:.95}).addTo(layer).bindPopup(html);
  let map, publicLayer, selection, places=[], points=[], firstView=true;
  const pin=params.get("pin");
  const enabled=new Set(Object.keys(colors).slice(0,4));
  for(const type of enabled){
    const label=document.createElement("label");
    label.innerHTML=`<input type="checkbox" checked><i style="background:${colors[type]}"></i>${type}`;
    label.onchange=e=>{if(e.target.checked)enabled.add(type);else enabled.delete(type);draw();};
    $("mapLegend").append(label);
  }
  function draw(){
    publicLayer.clearLayers();
    const visible=points.concat(places).filter(item=>enabled.has(item.type));
    const list=$("mapList");
    list.replaceChildren();
    for(const item of visible){
      const {type,point,label,url}=item;
      const dot=marker(publicLayer,type,point,`<b>${type}</b><br>${esc(label)}${url?`<br><a href="${esc(url)}">View public request</a>`:""}`);
      const entry=document.createElement("button");
      entry.textContent=type+" · "+label;
      entry.onclick=()=>{map.setView(point,14);dot.openPopup();};
      list.append(entry);
    }
    $("mapCounts").textContent=visible.length+" visible markers · Only donors with saved areas and requests with published pins appear here.";
    if(firstView&&visible.length){fit();firstView=false;}
  }
  function fit(){
    const bounds=publicLayer.getBounds();
    if(bounds.isValid())map.fitBounds(bounds,{padding:[30,30],maxZoom:12});
  }
  $("fit").onclick=fit;
  async function loadMap(){
    if(!map){
      map=createMap("areaMap");
      publicLayer=L.featureGroup().addTo(map);
      $("pinTools").hidden=!pin;
      map.on("click",e=>{
        if(!pin)return;
        if(selection)selection.remove();
        selection=marker(map,"SOS hospital",e.latlng,"Proposed hospital pin").openPopup();
        $("publishPin").disabled=false;
      });
    }
    map.invalidateSize();
    const [donors,pins]=await Promise.all([listings("public_donors","id,available,latitude,longitude,city"),listings("emergency_pins","*")]);
    const clusters=new Map();
    for(const d of donors){
      if(!d.available||!Number.isFinite(d.latitude)||!Number.isFinite(d.longitude))continue;
      const key=d.latitude+","+d.longitude;
      if(!clusters.has(key))clusters.set(key,{point:[d.latitude,d.longitude],count:0});
      clusters.get(key).count++;
    }
    points=[...clusters.values()].map(c=>({point:c.point,type:"Donor area",label:c.count+" available nearby"}))
      .concat(pins.map(p=>({type:"SOS hospital",point:[p.lat,p.lon],label:p.blood_group+" · "+p.hospital+", "+p.city,url:requestLink(p.id)})));
    draw();
    if(tab==="map")status("Public listings updated "+new Date().toLocaleTimeString()+" · Refreshes every 30 seconds");
  }
  async function setPin(remove){
    if(!session){needLogin("map");return;}
    const point=remove?null:selection?.getLatLng();
    if(!remove&&!point)return;
    if(!confirm(remove?"Remove the public pin?":"Publish this hospital location for your request?"))return;
    try{
      await rpc("publish_hospital_pin",{p_id:pin,p_lat:point?.lat??null,p_lon:point?.lng??null});
      selection?.remove();selection=null;$("publishPin").disabled=true;
      $("mapStatus").textContent=remove?"Pin removed.":"Hospital pin published.";
      await loadMap();
    }catch(e){$("mapStatus").textContent=e.message;}
  }
  $("publishPin").onclick=()=>setPin(false);
  $("removePin").onclick=()=>setPin(true);
  const position = () => new Promise((resolve,reject)=>{
    if(!navigator.geolocation)return reject(Error("Location unavailable. Use HTTPS or localhost."));
    navigator.geolocation.getCurrentPosition(p=>resolve(p.coords),reject,{timeout:12000,maximumAge:10000});
  });
  $("locate").onclick=async()=>{
    try{
      const pos=await position();
      firstView=false;
      map.setView([pos.latitude,pos.longitude],13);
      $("mapStatus").textContent="Centred. Select Search 15 km here to load facilities.";
    }catch(e){$("mapStatus").textContent=e.message;}
  };
  $("facilities").onclick=async()=>{
    const centre=map.getCenter();
    $("facilities").disabled=true;
    $("mapStatus").textContent="Looking up hospitals and blood banks…";
    try{
      const result=await fetch(cfg.url.replace(/\/$/,"")+"/functions/v1/nearby-facilities",{
        method:"POST",headers:{apikey:cfg.anonKey,"Content-Type":"application/json"},
        body:JSON.stringify({latitude:centre.lat,longitude:centre.wrap().lng}),signal:AbortSignal.timeout(35000)});
      const data=await result.json();
      if(!result.ok||!Array.isArray(data.elements))throw Error(data.error||"Could not load facilities.");
      places=[];
      for(const el of data.elements){
        const c=el.center||el,t=el.tags||{};
        if(!Number.isFinite(c.lat)||!Number.isFinite(c.lon)||centre.distanceTo([c.lat,c.lon])>15000)continue;
        const type=[t.amenity,t.healthcare].includes("blood_bank")?"Blood bank":"Hospital";
        places.push({type,point:[c.lat,c.lon],label:t.name||t["name:en"]||"Unnamed facility"});
      }
      firstView=false;
      draw();
      if(places.length)map.fitBounds(L.latLngBounds(places.map(p=>p.point)),{maxZoom:14,padding:[20,20]});
      $("mapStatus").textContent=places.length+" facilities within 15 km of the searched centre. Call to confirm services.";
    }catch(e){$("mapStatus").textContent=e.message+" Try Nearby hospitals from the home page.";}
    finally{$("facilities").disabled=false;}
  };

  let sharing=null, watching=null, travelMap, activeDot, shareTimer, expiryTimer, sending=false, fetching=false;
  function clearPoint(){
    clearTimeout(expiryTimer);
    activeDot?.remove();
    activeDot=null;
    $("travelMap").hidden=true;
  }
  async function stop(){
    const prior=sharing;
    sharing=null;watching=null;
    clearInterval(shareTimer);
    clearPoint();
    $("stopJourney").hidden=true;
    if(!prior)return;
    $("journeyStatus").textContent="Sharing stopped.";
    try{await rpc("share_journey",{p_offer:prior.id,p_lat:null,p_lon:null});}
    catch{$("journeyStatus").textContent="Sharing stopped locally. The last position may remain visible for up to two minutes.";}
  }
  async function sendPoint(){
    const link=sharing;
    if(!link||sending)return;
    if(document.hidden||Date.now()>=link.until){await stop();return;}
    sending=true;
    try{
      const pos=await position();
      if(sharing!==link||document.hidden)return;
      await rpc("share_journey",{p_offer:link.id,p_lat:+pos.latitude.toFixed(3),p_lon:+pos.longitude.toFixed(3)});
      if(sharing!==link){
        if(!sharing)await rpc("share_journey",{p_offer:link.id,p_lat:null,p_lon:null});
        return;
      }
      $("journeyStatus").textContent="Sharing with the requester until "+new Date(link.until).toLocaleTimeString()+". Last update "+new Date().toLocaleTimeString();
      await journeys();
    }catch(e){
      if(sharing===link){await stop();$("journeyStatus").textContent="Sharing stopped. "+e.message;}
    }finally{sending=false;}
  }
  async function journeys(){
    if(!session){needLogin("journey");return;}
    if(fetching)return;
    const seq=revision;
    fetching=true;
    try{
      const [offers,points]=await Promise.all([rpc("my_offers"),rpc("my_journeys")]);
      if(seq!==revision||tab!=="journey"||document.hidden)return;
      const live=offers.filter(o=>o.decision==="accepted"&&o.request_state==="open");
      if(sharing&&!live.some(o=>o.id===sharing.id))await stop();
      $("journeyList").innerHTML=live.map(o=>{
        const visible=points.some(p=>p.offer_id===o.id);
        const action=o.incoming?"View position":"Share my journey";
        const disabled=o.incoming?!visible:!!sharing;
        return `<div class="centre-bar"><span>${esc(o.listing)} · ${esc(o.donor_name)}</span><button data-offer="${esc(o.id)}" ${disabled?"disabled":""}>${o.incoming&&!visible?"No active position":action}</button></div>`;
      }).join("")||'<p>No active accepted offers. <a href="dashboard.html">Review offers →</a></p>';
      const point=points.find(p=>p.offer_id===watching);
      if(!point){clearPoint();return;}
      $("travelMap").hidden=false;
      if(!travelMap)travelMap=createMap("travelMap");
      travelMap.invalidateSize();
      const coords=[point.lat,point.lon];
      travelMap.setView(coords,14);
      activeDot?.remove();
      activeDot=marker(travelMap,"Journey",coords,"Approximate shared position");
      clearTimeout(expiryTimer);
      expiryTimer=setTimeout(clearPoint,Math.max(0,point.seconds_left)*1000);
    } finally {fetching=false;}
  }
  $("journeyList").onclick=async event=>{
    const b=event.target.closest("[data-offer]");
    if(!b)return;
    if(b.textContent==="View position"){
      watching=b.dataset.offer;
      clearPoint();
      journeys().catch(e=>status(e.message));
    }else if(!sharing&&confirm("Share your approximate journey with this requester while this tab is visible for up to 30 minutes?")){
      sharing={id:b.dataset.offer,until:Date.now()+1800000};
      $("stopJourney").hidden=false;
      $("journeyStatus").textContent="Getting your position…";
      shareTimer=setInterval(sendPoint,20000);
      await sendPoint();
    }
  };
  $("stopJourney").onclick=stop;
  window.addEventListener("pagehide",stop);
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden)stop();
    else if(tab==="journey")journeys().catch(e=>status(e.message));
  });
  async function route(){
    revision++;
    if(tab==="journey")stop();
    const tabs=["sos","map","insights","journey","assistant"];
    tab=tabs.includes(location.hash.slice(1))?location.hash.slice(1):"sos";
    for(const id of tabs)$(id).hidden=id!==tab;
    for(const a of document.querySelectorAll(".centre-tabs a"))a.setAttribute("aria-current",a.hash==="#"+tab?"page":"false");
    window.scrollTo(0,0);
    status("");
    if(tab==="assistant")return;
    if(!db){status("Supabase is unavailable. Check your connection and configuration.");return;}
    try{
      if(tab==="sos"&&!session)needLogin("sos");
      if(tab==="map")await loadMap();
      if(tab==="insights"){status("Loading activity…");await demand();}
      if(tab==="journey")await journeys();
    }catch(e){status("Unable to update. "+e.message);}
  }
  window.addEventListener("hashchange",route);
  if(db)db.auth.onAuthStateChange((event,next)=>{
    if(event!=="INITIAL_SESSION"&&session?.user.id===next?.user.id)return;
    if(session){
      stop();$("journeyList").replaceChildren();$("sosForm").reset();$("sosResult").replaceChildren();
    }
    session=next;
    setTimeout(route,0);
  });
  else route();
  setInterval(()=>{if(tab==="journey"&&!document.hidden)journeys().catch(e=>status(e.message));},10000);
  refreshWhileVisible(async()=>{if(tab==="map")await loadMap();});
})();
