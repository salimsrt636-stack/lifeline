(() => {
  function answer(text) {
    const q=String(text||"").toLowerCase();
    const blood=q.match(/\b(ab|o|a|b)\s*(\+|-|positive|negative)/);
    const group=blood ? blood[1].toUpperCase()+(["+","positive"].includes(blood[2])?"+":"-") : "";
    if(/eligib|symptom|medication|diagnos|can i donate|safe to/.test(q))return ["A hospital or blood bank must answer medical and eligibility questions.","nearby.html","Find a facility"];
    if(/register|sign up|create account|become/.test(q))return ["Create an account, then choose Register as donor in your profile.","index.html#join","Create account"];
    if(/log ?in|login|sign in/.test(q))return ["Use the Log in button to open your Lifeline account.","index.html#login","Open log in"];
    if(/my request|active request|offers|history|notification/.test(q))return ["Check incoming offers and request status in your dashboard.","dashboard.html#owned","My dashboard"];
    if(/hospital|blood bank|facilit/.test(q))return ["Use Find near me to search within 15 km. Call the facility to confirm services.","nearby.html","Nearby facilities"];
    if(/sos|emergency|urgent/.test(q))return ["Contact local emergency services directly. You can also publish a time-limited donor request.","response.html#sos","Open SOS"];
    if(/request|publish|post/.test(q))return ["Enter the group, location, units and deadline. Keep private details out of the public notes.","requests.html#requestFormSection","Create a request"];
    if(/donor|match/.test(q)||group)return [`Select the recipient group${group?" ("+group+")":""}, then choose Use my location or enter a city. The hospital must confirm suitability.`,"smart-match.html"+(group?"?group="+encodeURIComponent(group):""),"Find potential matches"];
    if(/map|track|journey/.test(q))return ["View hospital pins and approximate donor areas. Private journeys are available after an offer is accepted.","response.html#map","Open map"];
    if(/demand|stats|analytics/.test(q))return ["See recent community requests and trends.","response.html#insights","Explore demand"];
    return ["I can help with requests, donors, facilities, maps and your dashboard.","dashboard.html","Dashboard"];
  }
  window.LifelineAssistant=Object.freeze({answer});
})();
