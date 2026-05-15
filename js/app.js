/* =========================================================
   app.js – AutoQuote Pro v2.0
   Roles: courtier | backoffice
   ========================================================= */

/* ── DEMO USERS (hardcoded for training) ── */
const USERS = [
  { username:'john.broker',  password:'broker123',  role:'courtier',   name:'John Smith',    agency:'Smith Insurance',    avatar:'JS' },
  { username:'sarah.agent',  password:'broker123',  role:'courtier',   name:'Sarah Johnson', agency:'Johnson & Co',       avatar:'SJ' },
  { username:'admin',        password:'office123',  role:'backoffice', name:'Admin User',    department:'Underwriting',   avatar:'AU' },
  { username:'reviewer',     password:'office123',  role:'backoffice', name:'Marie Dupont',  department:'Risk Assessment', avatar:'MD' },
];

/* ── STORE (Azure SQL via /api) ── */
const API_BASE = location.hostname === 'localhost' && location.port !== '4280'
  ? 'http://localhost:7071/api'   // raw http-server -> hit func directly
  : '/api';                       // SWA CLI (4280) and production -> proxied

const Store = {
  async getQuotes() {
    try {
      const r = await fetch(`${API_BASE}/quotes`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) { console.error('getQuotes failed:', e); toast('Could not load quotes','err'); return []; }
  },

  async getMyQuotes(username) {
    try {
      const r = await fetch(`${API_BASE}/quotes?username=${encodeURIComponent(username)}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) { console.error('getMyQuotes failed:', e); toast('Could not load quotes','err'); return []; }
  },

  async saveQuote(q) {
    try {
      const r = await fetch(`${API_BASE}/quotes`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(q),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) { console.error('saveQuote failed:', e); toast('Save failed: '+e.message,'err'); throw e; }
  },

  async deleteQuote(id) {
    try {
      const r = await fetch(`${API_BASE}/quotes/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) { console.error('deleteQuote failed:', e); toast('Delete failed','err'); }
  },
};

/* ── AUTH ── */
const Auth = {
  SESSION_KEY: 'aq_session',
  current() { try { return JSON.parse(sessionStorage.getItem(this.SESSION_KEY)); } catch { return null; } },
  login(username, password) {
    const user = USERS.find(u=>u.username===username && u.password===password);
    if (!user) return false;
    sessionStorage.setItem(this.SESSION_KEY, JSON.stringify(user));
    return user;
  },
  logout() { sessionStorage.removeItem(this.SESSION_KEY); },
  isLoggedIn() { return !!this.current(); },
};

/* ── TOAST ── */
function toast(msg, type='') {
  const wrap = document.getElementById('toast-wrap');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<i class="ti ti-${type==='ok'?'check':type==='err'?'alert-circle':'info-circle'}"></i> ${msg}`;
  wrap.appendChild(el);
  setTimeout(()=>el.remove(), 3000);
}

/* ── ROUTER ── */
const Router = {
  go(page) {
    document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
    document.querySelectorAll('.nav-link').forEach(l=>l.classList.remove('active'));
    const el = document.getElementById(`page-${page}`);
    const nl = document.querySelector(`.nav-link[data-page="${page}"]`);
    if (el) el.classList.add('active');
    if (nl) nl.classList.add('active');
    window.scrollTo(0,0);
    if (page==='wizard')        Wizard.reset();
    if (page==='my-quotes')     MyQuotes.render();
    if (page==='bo-dashboard')  BODashboard.render();
    if (page==='bo-quotes')     BOQuotes.render();
  },
};

/* ── STARTUP ── */
function boot() {
  const user = Auth.current();
  if (!user) { showLogin(); return; }
  showApp(user);
}

function showLogin() {
  document.getElementById('login-screen').style.display = 'flex';
  document.getElementById('main-app').style.display = 'none';
}

function showApp(user) {
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('main-app').style.display = 'block';

  // Avatar & name
  const av = document.getElementById('nav-avatar');
  av.textContent = user.avatar;
  av.className = `user-avatar avatar-${user.role}`;
  document.getElementById('nav-name').textContent = user.name;
  const rb = document.getElementById('nav-role-badge');
  rb.textContent = user.role==='courtier' ? 'Courtier' : 'Back Office';
  rb.className = `user-role-badge role-${user.role}`;

  // Show correct nav
  document.getElementById('nav-courtier').style.display  = user.role==='courtier'   ? 'flex' : 'none';
  document.getElementById('nav-backoffice').style.display = user.role==='backoffice' ? 'flex' : 'none';

  // Default page
  if (user.role==='courtier')   Router.go('wizard');
  if (user.role==='backoffice') Router.go('bo-dashboard');
}

/* ═══════════════════════════════════════════════════════════
   WIZARD (Courtier)
   ═══════════════════════════════════════════════════════════ */
const Wizard = (() => {
  const STEPS_META = [
    {label:'Vehicle'}, {label:'Driver'}, {label:'Coverage'}, {label:'History'}, {label:'Quote'},
  ];

  const STEPS = [
    /* 0 – Vehicle */
    [
      { id:'inputMethod', q:'How would you like to identify the vehicle?', type:'choice', grid:'c2',
        opts:[{l:'Enter VIN Number',v:'vin',i:'ti-barcode'},{l:'Select Make & Model',v:'manual',i:'ti-list-search'}] },
      { id:'vin_or_vehicle', q:'', type:'vin_or_manual' },
      { id:'vehicleUse', q:'How is this vehicle primarily used?', type:'choice', grid:'c3',
        opts:[{l:'Personal / Pleasure',v:'personal',i:'ti-home'},{l:'Commute to Work',v:'commute',i:'ti-briefcase'},{l:'Business Use',v:'business',i:'ti-building'}] },
      { id:'mileage', q:'Estimated annual mileage?', type:'choice', grid:'c4',
        opts:[{l:'Under 5,000',v:'<5k',i:'ti-map-pin'},{l:'5k – 10k',v:'5-10k',i:'ti-map-pin'},{l:'10k – 20k',v:'10-20k',i:'ti-map-pin'},{l:'Over 20,000',v:'>20k',i:'ti-map-pin'}] },
      { id:'ownership', q:'How does the client own this vehicle?', type:'choice', grid:'c3',
        opts:[{l:'Own (Paid Off)',v:'owned',i:'ti-key'},{l:'Financed / Loan',v:'financed',i:'ti-credit-card'},{l:'Leased',v:'leased',i:'ti-file-invoice'}] },
    ],
    /* 1 – Driver */
    [
      { id:'personal', q:"Client's personal information", type:'personal_form' },
      { id:'marital', q:'Marital status?', type:'choice', grid:'c4',
        opts:[{l:'Single',v:'single',i:'ti-user'},{l:'Married',v:'married',i:'ti-heart'},{l:'Divorced',v:'divorced',i:'ti-user-minus'},{l:'Widowed',v:'widowed',i:'ti-user-x'}] },
      { id:'gender', q:'Gender on license?', type:'choice', grid:'c2',
        opts:[{l:'Male',v:'M',i:'ti-gender-male'},{l:'Female',v:'F',i:'ti-gender-female'}] },
      { id:'occupation', q:'Occupation?', type:'select',
        opts:['Employed – Office/Professional','Employed – Trade/Labor','Self-Employed','Government/Military','Student','Retired','Homemaker','Unemployed','Other'] },
      { id:'address', q:'Primary garaging address?', sub:'Where the vehicle is kept overnight.', type:'address' },
      { id:'parking', q:'Vehicle storage type?', type:'choice', grid:'c4',
        opts:[{l:'Private Garage',v:'garage',i:'ti-home-2'},{l:'Driveway',v:'driveway',i:'ti-road'},{l:'Carport',v:'carport',i:'ti-building-arch'},{l:'Street / Lot',v:'street',i:'ti-parking'}] },
    ],
    /* 2 – Coverage */
    [
      { id:'coverageGoal', q:"Client's coverage priority?", type:'choice', grid:'c3',
        opts:[{l:'Lowest Price',v:'price',i:'ti-coin'},{l:'Balanced Value',v:'balanced',i:'ti-scale'},{l:'Maximum Protection',v:'protection',i:'ti-shield-check'}] },
      { id:'deductible', q:'Preferred deductible?', type:'choice', grid:'c4',
        opts:[{l:'$250',v:'250',i:'ti-currency-dollar'},{l:'$500',v:'500',i:'ti-currency-dollar'},{l:'$1,000',v:'1000',i:'ti-currency-dollar'},{l:'$2,000',v:'2000',i:'ti-currency-dollar'}] },
      { id:'currentInsurer', q:'Current or previous insurer?', type:'select',
        opts:['State Farm','GEICO','Progressive','Allstate','USAA','Liberty Mutual','Farmers','Nationwide','Travelers','American Family','AAA','Never insured','Other'] },
    ],
    /* 3 – History */
    [
      { id:'yearsLicensed', q:'How long has the client been licensed?', type:'choice', grid:'c4',
        opts:[{l:'< 1 Year',v:'<1',i:'ti-license'},{l:'1 – 3 Years',v:'1-3',i:'ti-license'},{l:'3 – 10 Years',v:'3-10',i:'ti-license'},{l:'10+ Years',v:'10+',i:'ti-license'}] },
      { id:'accidents', q:'Accidents in the last 5 years?', type:'choice', grid:'c4',
        opts:[{l:'None',v:'0',i:'ti-shield-check'},{l:'1',v:'1',i:'ti-alert-circle'},{l:'2',v:'2',i:'ti-alert-triangle'},{l:'3+',v:'3+',i:'ti-alert-octagon'}] },
      { id:'violations', q:'Moving violations in the last 3 years?', type:'choice', grid:'c4',
        opts:[{l:'None',v:'0',i:'ti-check'},{l:'1 Minor',v:'1_minor',i:'ti-minus'},{l:'2+ Minor',v:'2_minor',i:'ti-alert-circle'},{l:'Major / DUI',v:'major',i:'ti-alert-octagon'}] },
      { id:'sr22', q:'SR-22 / FR-44 filing required?', type:'choice', grid:'c2',
        opts:[{l:'No',v:'no',i:'ti-check'},{l:'Yes',v:'yes',i:'ti-file-certificate'}] },
      { id:'goodStudent', q:'Eligible for good student discount?', type:'choice', grid:'c2',
        opts:[{l:'Yes (B avg or higher)',v:'yes',i:'ti-school'},{l:'No / N/A',v:'no',i:'ti-x'}] },
    ],
  ];

  let stepIdx=0, qIdx=0, formData={}, multiSel={};

  function totalQ() { return STEPS.reduce((s,a)=>s+a.length,0); }
  function answeredQ() { return STEPS.slice(0,stepIdx).reduce((s,a)=>s+a.length,0)+qIdx; }

  function reset() { stepIdx=0; qIdx=0; formData={}; multiSel={}; renderWizard(); }

  function renderWizard() {
    const q = STEPS[stepIdx]?.[qIdx];
    if (!q) { showQuoteStep(); return; }
    const pct = Math.round((answeredQ()/totalQ())*100);

    document.getElementById('wiz-step-track').innerHTML = STEPS_META.map((s,i)=>{
      const cls = i<stepIdx?'done':i===stepIdx?'active':'';
      const icon = i<stepIdx?'<i class="ti ti-check" style="font-size:11px"></i>':i+1;
      return `<div class="step-item"><div class="step-dot ${cls}">${icon}</div><div class="step-lbl ${i===stepIdx?'active':''}">${s.label}</div></div>`;
    }).join('');
    document.querySelector('.progress-fill').style.width = pct+'%';
    document.getElementById('wiz-q-label').textContent = `${STEPS_META[stepIdx].label} · Question ${qIdx+1} of ${STEPS[stepIdx].length}`;
    document.getElementById('wiz-q-text').textContent = q.q;
    const sub = document.getElementById('wiz-q-sub');
    sub.textContent = q.sub||''; sub.style.display = q.sub?'block':'none';

    const body = document.getElementById('wiz-q-body');
    body.innerHTML=''; body.appendChild(buildQuestion(q));
    body.classList.remove('fade-up'); void body.offsetWidth; body.classList.add('fade-up');
    document.getElementById('wiz-back').style.display = (stepIdx===0&&qIdx===0)?'none':'';
  }

  function buildQuestion(q) {
    const div = document.createElement('div');

    /* Client info box shown at top of first question */
    if (stepIdx===0 && qIdx===0) {
      div.innerHTML = `<div class="client-box">
        <div class="client-box-lbl"><i class="ti ti-user-circle"></i> Client Information</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="form-group" style="margin:0">
            <label class="form-label">Client First Name</label>
            <input type="text" id="cl-fname" value="${formData.clientFirstName||''}" placeholder="First name">
          </div>
          <div class="form-group" style="margin:0">
            <label class="form-label">Client Last Name</label>
            <input type="text" id="cl-lname" value="${formData.clientLastName||''}" placeholder="Last name">
          </div>
          <div class="form-group" style="margin:0;grid-column:1/-1">
            <label class="form-label">Courtier Notes (optional)</label>
            <input type="text" id="cl-notes" value="${formData.courtierNotes||''}" placeholder="e.g. Referred by existing client, urgent">
          </div>
        </div>
      </div>`;
      const choiceDiv = document.createElement('div');
      buildChoiceInto(choiceDiv, q);
      div.appendChild(choiceDiv);
      return div;
    }

    if (q.type==='choice')        buildChoiceInto(div, q);
    else if (q.type==='multi_choice') buildMultiChoiceInto(div, q);
    else if (q.type==='select')   buildSelectInto(div, q);
    else if (q.type==='address')  buildAddressInto(div, q);
    else if (q.type==='personal_form') buildPersonalFormInto(div, q);
    else if (q.type==='vin_or_manual') buildVinOrManualInto(div, q);
    return div;
  }

  function buildChoiceInto(div, q) {
    const grid = document.createElement('div');
    grid.className = `choice-grid ${q.grid||'c2'}`;
    grid.innerHTML = q.opts.map(o=>`
      <button class="choice-btn ${formData[q.id]===o.v?'selected':''}" data-val="${o.v}">
        <i class="ti ${o.i}" aria-hidden="true"></i>${o.l}
      </button>`).join('');
    grid.querySelectorAll('.choice-btn').forEach(btn=>{
      btn.onclick = () => {
        if (stepIdx===0 && qIdx===0) {
          formData.clientFirstName = document.getElementById('cl-fname')?.value.trim()||'';
          formData.clientLastName  = document.getElementById('cl-lname')?.value.trim()||'';
          formData.courtierNotes   = document.getElementById('cl-notes')?.value.trim()||'';
        }
        formData[q.id] = btn.dataset.val;
        advance();
      };
    });
    div.appendChild(grid);
  }

  function buildMultiChoiceInto(div, q) {
    if (!multiSel[q.id]) multiSel[q.id]=[];
    div.innerHTML=`<div class="choice-grid ${q.grid||'c3'}">
      ${q.opts.map(o=>`<button class="choice-btn ${multiSel[q.id].includes(o.v)?'selected':''}" data-val="${o.v}">
        <i class="ti ${o.i}" aria-hidden="true"></i>${o.l}</button>`).join('')}
    </div>
    <div style="margin-top:14px;text-align:right">
      <button class="btn btn-primary" id="multi-next">Continue <i class="ti ti-arrow-right"></i></button>
    </div>`;
    div.querySelectorAll('.choice-btn').forEach(btn=>{
      btn.onclick=()=>{
        const v=btn.dataset.val;
        if(v==='none'){multiSel[q.id]=['none'];}
        else{
          const ni=multiSel[q.id].indexOf('none'); if(ni>-1)multiSel[q.id].splice(ni,1);
          const ii=multiSel[q.id].indexOf(v); if(ii>-1)multiSel[q.id].splice(ii,1); else multiSel[q.id].push(v);
        }
        div.querySelectorAll('.choice-btn').forEach(b=>b.classList.toggle('selected',multiSel[q.id].includes(b.dataset.val)));
      };
    });
    div.querySelector('#multi-next').onclick=()=>{ formData[q.id]=multiSel[q.id].join(','); advance(); };
  }

  function buildSelectInto(div, q) {
    div.innerHTML=`<div style="margin-top:8px">
      <select id="sel-q"><option value="">Select…</option>
        ${q.opts.map(o=>`<option value="${o}"${formData[q.id]===o?'selected':''}>${o}</option>`).join('')}
      </select>
      <div style="margin-top:14px;text-align:right">
        <button class="btn btn-primary" id="sel-next">Continue <i class="ti ti-arrow-right"></i></button>
      </div>
    </div>`;
    div.querySelector('#sel-next').onclick=()=>{
      const v=div.querySelector('#sel-q').value;
      if(!v){toast('Please make a selection','err');return;}
      formData[q.id]=v; advance();
    };
  }

  function buildAddressInto(div) {
    div.innerHTML=`<div class="autocomplete-wrap">
      <input type="text" id="addr-inp" placeholder="Start typing address…" autocomplete="off" value="${formData.address||''}">
      <div class="autocomplete-list" id="addr-list" style="display:none"></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px">
      <div class="form-group"><label class="form-label">City</label><input type="text" id="addr-city" value="${formData.city||''}"></div>
      <div class="form-group"><label class="form-label">State (abbr.)</label><input type="text" id="addr-state" maxlength="2" value="${formData.state||''}"></div>
      <div class="form-group"><label class="form-label">ZIP Code</label><input type="text" id="addr-zip" maxlength="10" value="${formData.zip||''}"></div>
    </div>
    <div style="margin-top:12px;text-align:right">
      <button class="btn btn-primary" id="addr-next">Continue <i class="ti ti-arrow-right"></i></button>
    </div>`;

    let debounce;
    div.querySelector('#addr-inp').addEventListener('input', e=>{
      clearTimeout(debounce);
      if(e.target.value.length<4){div.querySelector('#addr-list').style.display='none';return;}
      debounce=setTimeout(async()=>{
        try{
          const results=await API.searchAddress(e.target.value);
          const list=div.querySelector('#addr-list');
          if(!results.length){list.style.display='none';return;}
          list.innerHTML=results.map((r,i)=>`<div class="ac-item" data-i="${i}">${r.label}</div>`).join('');
          list.style.display='block';
          list.querySelectorAll('.ac-item').forEach((item,i)=>{
            item.onclick=()=>{
              const r=results[i];
              div.querySelector('#addr-inp').value = r.street||r.label;
              div.querySelector('#addr-city').value = r.city;
              div.querySelector('#addr-state').value = r.state;
              div.querySelector('#addr-zip').value = r.zip;
              list.style.display='none';
            };
          });
        }catch{}
      },350);
    });

    div.querySelector('#addr-next').onclick=()=>{
      formData.address=div.querySelector('#addr-inp').value;
      formData.city=div.querySelector('#addr-city').value;
      formData.state=div.querySelector('#addr-state').value.toUpperCase();
      formData.zip=div.querySelector('#addr-zip').value;
      if(!formData.address){toast('Please enter an address','err');return;}
      advance();
    };
  }

  function buildPersonalFormInto(div) {
    const curYear=new Date().getFullYear();
    div.innerHTML=`<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="form-group"><label class="form-label">First Name</label><input type="text" id="p-fname" value="${formData.firstName||''}"></div>
      <div class="form-group"><label class="form-label">Last Name</label><input type="text" id="p-lname" value="${formData.lastName||''}"></div>
      <div class="form-group"><label class="form-label">Date of Birth</label><input type="date" id="p-dob" value="${formData.dob||''}"></div>
      <div class="form-group"><label class="form-label">Email (optional)</label><input type="email" id="p-email" value="${formData.email||''}"></div>
      <div class="form-group"><label class="form-label">License Year</label>
        <select id="p-lic">
          <option value="">Select year…</option>
          ${Array.from({length:60},(_,i)=>{const y=curYear-i;return`<option value="${y}"${formData.licenseYear==y?'selected':''}>${y}</option>`;}).join('')}
        </select>
      </div>
      <div class="form-group"><label class="form-label">License State</label>
        <select id="p-licstate">
          <option value="">Select…</option>
          ${['AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY','DC'].map(s=>`<option value="${s}"${formData.licenseState===s?'selected':''}>${s}</option>`).join('')}
        </select>
      </div>
    </div>
    <div style="margin-top:12px;text-align:right">
      <button class="btn btn-primary" id="pf-next">Continue <i class="ti ti-arrow-right"></i></button>
    </div>`;
    div.querySelector('#pf-next').onclick=()=>{
      const fname=div.querySelector('#p-fname').value.trim();
      const lname=div.querySelector('#p-lname').value.trim();
      if(!fname||!lname){toast('Name is required','err');return;}
      formData.firstName=fname; formData.lastName=lname;
      formData.dob=div.querySelector('#p-dob').value;
      formData.email=div.querySelector('#p-email').value;
      formData.licenseYear=div.querySelector('#p-lic').value;
      formData.licenseState=div.querySelector('#p-licstate').value;
      advance();
    };
  }

  function buildVinOrManualInto(div) {
    if (formData.inputMethod==='vin') {
      div.innerHTML=`<div class="vin-box">
        <div class="vin-lbl"><i class="ti ti-barcode"></i> Vehicle Identification Number (VIN)</div>
        <div class="vin-row">
          <input type="text" id="vin-inp" maxlength="17" placeholder="e.g. 1HGCM82633A004352" value="${formData.vin||''}">
          <button class="btn btn-primary" id="vin-btn"><i class="ti ti-search"></i> Decode</button>
        </div>
        <div class="vin-result" id="vin-result"></div>
      </div>
      <div style="margin-top:14px;text-align:right;display:none" id="vin-next-row">
        <button class="btn btn-primary" id="vin-next">Continue <i class="ti ti-arrow-right"></i></button>
      </div>`;
      div.querySelector('#vin-btn').onclick=async()=>{
        const vin=div.querySelector('#vin-inp').value.trim().toUpperCase();
        if(vin.length!==17){toast('VIN must be exactly 17 characters','err');return;}
        const btn=div.querySelector('#vin-btn');
        btn.disabled=true; btn.innerHTML='<span class="spinner" style="width:14px;height:14px;border-width:2px"></span>';
        try{
          const info=await API.decodeVIN(vin);
          Object.assign(formData,{vin,make:info.make,model:info.model,year:info.year,bodyStyle:info.body,fuelType:info.fuel,engine:info.engine});
          div.querySelector('#vin-result').innerHTML=`
            <div class="vf"><span class="vk">Make</span><span class="vv">${info.make||'—'}</span></div>
            <div class="vf"><span class="vk">Model</span><span class="vv">${info.model||'—'}</span></div>
            <div class="vf"><span class="vk">Year</span><span class="vv">${info.year||'—'}</span></div>
            <div class="vf"><span class="vk">Body</span><span class="vv">${info.body||'—'}</span></div>
            <div class="vf"><span class="vk">Fuel</span><span class="vv">${info.fuel||'—'}</span></div>`;
          div.querySelector('#vin-result').classList.add('show');
          div.querySelector('#vin-next-row').style.display='block';
        }catch(e){toast('VIN decode failed: '+e.message,'err');}
        btn.disabled=false; btn.innerHTML='<i class="ti ti-search"></i> Decode';
      };
      div.querySelector('#vin-next').onclick=()=>advance();
    } else {
      div.innerHTML=`<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div class="form-group">
          <label class="form-label">Make</label>
          <div class="autocomplete-wrap">
            <input type="text" id="make-inp" placeholder="Type make…" value="${formData.make||''}">
            <div class="autocomplete-list" id="make-list" style="display:none"></div>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Year</label>
          <select id="year-sel">
            <option value="">Year…</option>
            ${Array.from({length:36},(_,i)=>{const y=2025-i;return`<option value="${y}"${formData.year==y?'selected':''}>${y}</option>`;}).join('')}
          </select>
        </div>
        <div class="form-group" style="grid-column:1/-1">
          <label class="form-label">Model</label>
          <select id="model-sel" ${formData.make?'':'disabled'}>
            <option value="">Select make first…</option>
            ${formData.model?`<option value="${formData.model}" selected>${formData.model}</option>`:''}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Body Style</label>
          <select id="body-sel">
            <option value="">Select…</option>
            ${['Sedan','Coupe','SUV / Crossover','Pickup Truck','Minivan','Convertible','Hatchback','Wagon','Van'].map(b=>`<option value="${b}"${formData.bodyStyle===b?'selected':''}>${b}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Fuel Type</label>
          <select id="fuel-sel">
            <option value="">Select…</option>
            ${['Gasoline','Diesel','Electric','Hybrid','Plug-in Hybrid','Flex Fuel'].map(f=>`<option value="${f}"${formData.fuelType===f?'selected':''}>${f}</option>`).join('')}
          </select>
        </div>
      </div>
      <div style="margin-top:12px;text-align:right">
        <button class="btn btn-primary" id="manual-next">Continue <i class="ti ti-arrow-right"></i></button>
      </div>`;

      let makesAll=[];
      API.getMakes().then(m=>{makesAll=m;}).catch(()=>{});
      div.querySelector('#make-inp').addEventListener('input',()=>{
        const v=div.querySelector('#make-inp').value.toLowerCase();
        const matches=makesAll.filter(m=>m.name.toLowerCase().includes(v)).slice(0,8);
        const list=div.querySelector('#make-list');
        if(!matches.length||!v){list.style.display='none';return;}
        list.innerHTML=matches.map(m=>`<div class="ac-item" data-name="${m.name}">${m.name}</div>`).join('');
        list.style.display='block';
        list.querySelectorAll('.ac-item').forEach(item=>{
          item.onclick=async()=>{
            div.querySelector('#make-inp').value=item.dataset.name;
            list.style.display='none';
            const year=div.querySelector('#year-sel').value;
            const modelSel=div.querySelector('#model-sel');
            modelSel.innerHTML='<option>Loading…</option>'; modelSel.disabled=true;
            try{
              const models=year?await API.getModelsByYear(item.dataset.name,year):await API.getModels(item.dataset.name);
              modelSel.innerHTML='<option value="">Select model…</option>'+models.map(m=>`<option value="${m}">${m}</option>`).join('');
              modelSel.disabled=false;
            }catch{modelSel.innerHTML='<option>Error loading</option>';modelSel.disabled=false;}
          };
        });
      });
      div.querySelector('#manual-next').onclick=()=>{
        const make=div.querySelector('#make-inp').value.trim();
        const year=div.querySelector('#year-sel').value;
        const model=div.querySelector('#model-sel').value;
        if(!make||!year||!model){toast('Please fill Make, Year and Model','err');return;}
        formData.make=make; formData.year=year; formData.model=model;
        formData.bodyStyle=div.querySelector('#body-sel').value;
        formData.fuelType=div.querySelector('#fuel-sel').value;
        advance();
      };
    }
  }

  function advance() {
    if (qIdx<STEPS[stepIdx].length-1){qIdx++;renderWizard();return;}
    if (stepIdx<STEPS.length-1){stepIdx++;qIdx=0;renderWizard();return;}
    showQuoteStep();
  }
  function goBack() {
    if (qIdx>0){qIdx--;renderWizard();return;}
    if (stepIdx>0){stepIdx--;qIdx=STEPS[stepIdx].length-1;renderWizard();}
  }

  async function showQuoteStep() {
    document.getElementById('wiz-step-track').innerHTML = STEPS_META.map(s=>
      `<div class="step-item"><div class="step-dot done"><i class="ti ti-check" style="font-size:11px"></i></div><div class="step-lbl">${s.label}</div></div>`
    ).join('');
    document.querySelector('.progress-fill').style.width='100%';
    document.getElementById('wiz-q-label').textContent='Step 5 of 5 – Choose a Plan';
    document.getElementById('wiz-q-text').textContent='Calculating options…';
    document.getElementById('wiz-q-sub').style.display='none';
    document.getElementById('wiz-back').style.display='none';
    const body=document.getElementById('wiz-q-body');
    body.innerHTML='<div class="loading-wrap"><div class="spinner"></div><p>Running pricing engine…</p></div>';

    try {
      const quote = await API.generateQuote(formData);
      const user  = Auth.current();
      /* Prepare record but do NOT save yet — wait for agent to pick a plan */
      formData._id            = 'AQ-'+Date.now();
      formData._ts            = new Date().toISOString();
      formData._quote         = quote;
      formData._submittedBy   = user.username;
      formData._submitterName = user.name;
      formData._agency        = user.agency||'';
      formData._boNote        = '';
      formData._selectedPlan  = null;
      formData._adjustedPlan  = null;

      document.getElementById('wiz-q-text').textContent =
        `Choose a plan for ${formData.clientFirstName||formData.firstName||'Client'} · ${quote.vehicle_summary}`;
      renderQuoteResult(quote, body);
    } catch(e) {
      body.innerHTML=`<div style="text-align:center;padding:28px">
        <i class="ti ti-alert-triangle" style="font-size:34px;color:var(--danger)"></i>
        <p style="margin-top:10px;font-weight:600">Error: ${e.message}</p>
        <button class="btn btn-primary" style="margin-top:14px" onclick="Wizard.reset()">Try Again</button>
      </div>`;
    }
  }

  function renderQuoteResult(q, container) {
    const plans = q.plans||[];

    /* Needs back-office review ONLY for genuinely dangerous histories,
       NOT for pricing factors like state, car type, or age              */
    const needsReview =
      formData.sr22         === 'yes'   ||   // SR-22 filing required
      formData.violations   === 'major' ||   // DUI / reckless driving
      formData.accidents    === '3+'    ||   // 3 or more accidents
      (formData.accidents   === '2' && formData.violations !== '0' && formData.violations !== undefined);

    container.innerHTML = `
      <div style="background:var(--blue-light);border:1px solid var(--blue-mid);border-radius:var(--radius);padding:10px 13px;margin-bottom:14px;font-size:13px;color:var(--blue)">
        ℹ ${q.personalized_note||''}
      </div>
      ${needsReview
        ? `<div style="background:#fef2f2;border:1px solid #fecaca;border-radius:var(--radius);padding:10px 13px;margin-bottom:14px;font-size:12px;color:var(--danger);display:flex;align-items:center;gap:8px">
            <i class="ti ti-alert-triangle"></i>
            <div><strong>Back Office review required.</strong> This application has high-risk history factors (${needsReview ? [formData.sr22==='yes'&&'SR-22',formData.violations==='major'&&'major violation',formData.accidents==='3+'&&'3+ accidents'].filter(Boolean).join(', ') : ''}). Selecting a plan will send it for review before finalisation.</div>
           </div>`
        : `<div style="background:#f0fdf4;border:1px solid #86efac;border-radius:var(--radius);padding:10px 13px;margin-bottom:14px;font-size:12px;color:var(--success);display:flex;align-items:center;gap:8px">
            <i class="ti ti-shield-check"></i> <strong>No review required.</strong> Selecting a plan will approve this application immediately.
           </div>`
      }
      ${q.discounts_applied?.length ? `<p style="font-size:12px;color:var(--success);margin-bottom:10px"><i class="ti ti-discount" style="vertical-align:-2px"></i> Discounts: ${q.discounts_applied.join(' · ')}</p>` : ''}
      <div class="quote-grid">
        ${plans.map(p=>`
        <div class="plan-card ${p.recommended?'recommended':''}">
          ${p.recommended ? '<div class="plan-badge">⭐ Recommended</div>' : ''}
          <div class="plan-tier">${p.name}</div>
          <div class="plan-tag">${p.tag||''}</div>
          <div class="plan-price">$${p.monthly}<span>/mo</span></div>
          <div class="plan-annual">$${p.annual}/yr · Ded: ${p.deductible||'N/A'}</div>
          <hr class="plan-hr">
          <ul class="plan-features">
            ${(p.coverages||[]).map(c=>`<li><i class="ti ti-check"></i>${c}</li>`).join('')}
          </ul>
          <button class="btn ${p.recommended?'btn-primary':'btn-secondary'}"
            style="width:100%;margin-top:12px;justify-content:center"
            onclick="Wizard.selectPlan('${p.id}')">
            <i class="ti ti-${needsReview?'send':'check'}"></i>
            ${needsReview ? 'Submit for Review' : 'Select this Plan'}
          </button>
        </div>`).join('')}
      </div>
      <p style="font-size:11px;color:var(--text-ter);margin-top:14px">⚠ TRAINING ONLY · All prices are simulated</p>`;
  }

  async function selectPlan(planId) {
    const q    = formData._quote;
    const plan = q?.plans?.find(p => p.id === planId);
    if (!plan) { toast('Plan not found — please try again', 'err'); return; }

    /* Same explicit-factors logic as the banner above */
    const needsReview =
      formData.sr22         === 'yes'   ||
      formData.violations   === 'major' ||
      formData.accidents    === '3+'    ||
      (formData.accidents   === '2' && formData.violations !== '0' && formData.violations !== undefined);

    formData._selectedPlan = plan;
    formData._status       = needsReview ? 'pending_review' : 'approved';
    await Store.saveQuote({...formData});

    if (needsReview) {
      toast('⚠ High-risk history — sent to Back Office for review', 'warn');
    } else {
      toast('✅ Plan selected · Application approved!', 'ok');
    }
    setTimeout(() => Router.go('my-quotes'), 900);
  }

  function getFormData() { return formData; }
  return { reset, goBack, selectPlan, getFormData };
})();

/* ═══════════════════════════════════════════════════════════
   MY QUOTES (Courtier view)
   ═══════════════════════════════════════════════════════════ */
const MyQuotes = {
  async render() {
    const user   = Auth.current();
    const quotes = await Store.getMyQuotes(user.username);
    const counts = { total:quotes.length, pending_review:0, approved:0, rejected:0 };
    quotes.forEach(q=>{ if(counts[q._status]!==undefined) counts[q._status]++; });

    document.getElementById('my-stats').innerHTML=`
      <div class="stat-card"><div class="stat-lbl">Total Quotes</div><div class="stat-val">${counts.total}</div></div>
      <div class="stat-card"><div class="stat-lbl">Under Review</div><div class="stat-val" style="color:var(--warning)">${counts.pending_review}</div></div>
      <div class="stat-card"><div class="stat-lbl">Approved</div><div class="stat-val" style="color:var(--success)">${counts.approved}</div></div>
      <div class="stat-card"><div class="stat-lbl">Rejected</div><div class="stat-val" style="color:var(--danger)">${counts.rejected}</div></div>`;

    const tbody=document.getElementById('my-quotes-tbody');
    if(!quotes.length){
      tbody.innerHTML='<tr><td colspan="9" style="text-align:center;padding:30px;color:var(--text-ter)">No quotes yet. <a href="#" onclick="Router.go(\'wizard\')">Start your first quote →</a></td></tr>';
      return;
    }
    tbody.innerHTML=quotes.map(q=>{
      const sel     = q._selectedPlan;
      const adj     = q._adjustedPlan;
      const client  = [q.clientFirstName,q.clientLastName].filter(Boolean).join(' ')||q.firstName||'—';
      const selPrice = sel ? `$${sel.monthly}/mo` : '—';
      const adjPrice = adj ? `<strong style="color:var(--purple)">$${adj.monthly}/mo</strong>` : '—';
      const canDL    = q._status==='approved';
      const boNoteBtn= q._boNote
        ? `<button class="btn btn-sm btn-ghost" title="${q._boNote}" onclick="alert('Back Office Note:\\n\\n${q._boNote.replace(/\\/g,'\\\\').replace(/'/g,"\\'")}')"><i class="ti ti-message"></i></button>` : '';
      const dlBtn = canDL
        ? `<button class="btn btn-sm btn-secondary" onclick="downloadPDF('${q._id}')"><i class="ti ti-file-download"></i></button>` : '';
      return `<tr>
        <td><span style="font-family:monospace;font-size:11px;color:var(--text-sec)">${q._id}</span></td>
        <td>${client}</td>
        <td style="font-size:12px">${q.year||''} ${q.make||''} ${q.model||''}</td>
        <td style="font-size:12px">${sel?.name||'—'}</td>
        <td>${selPrice}</td>
        <td>${adjPrice}</td>
        <td>${statusBadge(q._status)}</td>
        <td style="font-size:11px;color:var(--text-sec)">${q._ts?new Date(q._ts).toLocaleDateString('en-US'):''}</td>
        <td style="display:flex;gap:4px">${dlBtn}${boNoteBtn}</td>
      </tr>`;
    }).join('');
  },
};

/* ═══════════════════════════════════════════════════════════
   BACK OFFICE DASHBOARD
   ═══════════════════════════════════════════════════════════ */
const BODashboard = {
  async render() {
    const all = await Store.getQuotes();
    const counts={total:all.length, pending_review:0, approved:0, rejected:0};
    all.forEach(q=>{ if(counts[q._status]!==undefined) counts[q._status]++; });

    document.getElementById('bo-stats').innerHTML=`
      <div class="stat-card"><div class="stat-lbl">Total Quotes</div><div class="stat-val">${counts.total}</div></div>
      <div class="stat-card"><div class="stat-lbl">Flagged for Review</div><div class="stat-val" style="color:var(--danger)">${counts.pending_review}</div></div>
      <div class="stat-card"><div class="stat-lbl">Approved</div><div class="stat-val" style="color:var(--success)">${counts.approved}</div></div>
      <div class="stat-card"><div class="stat-lbl">Rejected</div><div class="stat-val" style="color:var(--danger)">${counts.rejected}</div></div>`;

    const flagged = all.filter(q=>q._status==='pending_review');
    document.getElementById('bo-pending-list').innerHTML = flagged.length
      ? flagged.map(q=>`<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border)">
          <div>
            <div style="font-size:13px;font-weight:600">${[q.clientFirstName,q.clientLastName].filter(Boolean).join(' ')||q.firstName||'Client'}</div>
            <div style="font-size:11px;color:var(--text-sec)">${q.year||''} ${q.make||''} · <span style="color:var(--danger);font-weight:600">${[q.sr22==='yes'&&'SR-22',q.violations==='major'&&'Major violation',q.accidents==='3+'&&'3+ accidents'].filter(Boolean).join(' · ')||'High risk'}</span> · by ${q._submitterName||q._submittedBy}</div>
            <div style="font-size:11px;color:var(--text-sec)">Plan selected: <strong>${q._selectedPlan?.name||'—'}</strong> at $${q._selectedPlan?.monthly||'—'}/mo</div>
          </div>
          <button class="btn btn-sm btn-purple" onclick="Modal.open('${q._id}')"><i class="ti ti-clipboard-check"></i> Review</button>
        </div>`).join('')
      : '<div class="empty-state"><i class="ti ti-shield-check"></i><p>No flagged applications</p></div>';

    const byCourtier={};
    all.forEach(q=>{
      if(!byCourtier[q._submittedBy]) byCourtier[q._submittedBy]={name:q._submitterName||q._submittedBy,count:0,approved:0};
      byCourtier[q._submittedBy].count++;
      if(q._status==='approved') byCourtier[q._submittedBy].approved++;
    });
    document.getElementById('bo-by-courtier').innerHTML = Object.values(byCourtier).length
      ? Object.values(byCourtier).map(c=>`
        <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border)">
          <div>
            <div style="font-size:13px;font-weight:600">${c.name}</div>
            <div style="font-size:11px;color:var(--text-sec)">${c.count} quotes · ${c.approved} approved</div>
          </div>
          <div style="font-size:12px;font-weight:700;color:var(--blue)">${c.count?Math.round(c.approved/c.count*100):0}%</div>
        </div>`).join('')
      : '<div class="empty-state"><i class="ti ti-users"></i><p>No data yet</p></div>';
  },
};

/* ═══════════════════════════════════════════════════════════
   BACK OFFICE ALL QUOTES
   ═══════════════════════════════════════════════════════════ */
const BOQuotes = {
  async render(filter='all') {
    let quotes = await Store.getQuotes();
    if(filter!=='all') quotes=quotes.filter(q=>q._status===filter);

    const tbody=document.getElementById('bo-quotes-tbody');
    if(!quotes.length){
      tbody.innerHTML=`<tr><td colspan="10" style="text-align:center;padding:30px;color:var(--text-ter)">No quotes found.</td></tr>`;
      return;
    }
    tbody.innerHTML=quotes.map(q=>{
      const sel    = q._selectedPlan;
      const adj    = q._adjustedPlan;
      const client = [q.clientFirstName,q.clientLastName].filter(Boolean).join(' ')||q.firstName||'—';
      const riskC  = q._quote?.risk_tier==='low'?'b-green':q._quote?.risk_tier==='high'?'b-orange':'b-blue';
      const selTxt = sel ? `${sel.name} · $${sel.monthly}/mo` : '—';
      const adjTxt = adj ? `<strong style="color:var(--purple)">${adj.name} · $${adj.monthly}/mo</strong>` : '<span style="color:var(--text-ter)">unchanged</span>';
      return `<tr>
        <td><span style="font-family:monospace;font-size:10px;color:var(--text-sec)">${q._id}</span></td>
        <td style="font-size:12px">${q._submitterName||q._submittedBy}</td>
        <td>${client}</td>
        <td style="font-size:12px">${q.year||''} ${q.make||''} ${q.model||''}</td>
        <td><span class="status-badge ${riskC}" style="font-size:10px">${q._quote?.risk_tier||'—'}</span></td>
        <td style="font-size:12px">${selTxt}</td>
        <td style="font-size:12px">${adjTxt}</td>
        <td>${statusBadge(q._status)}</td>
        <td style="font-size:11px;color:var(--text-sec)">${q._ts?new Date(q._ts).toLocaleDateString('en-US'):''}</td>
        <td style="display:flex;gap:4px">
          <button class="btn btn-sm btn-purple" onclick="Modal.open('${q._id}')"><i class="ti ti-clipboard-check"></i> Review</button>
          <button class="btn btn-sm btn-secondary" onclick="boDelete('${q._id}')"><i class="ti ti-trash"></i></button>
        </td>
      </tr>`;
    }).join('');
  },

  async exportCSV() {
    const quotes = await Store.getQuotes();
    if(!quotes.length){toast('No quotes to export','err');return;}
    const hdr=['ID','Date','Courtier','Client','Make','Model','Year','State','Risk','Est.Monthly','Adj.Monthly','Status'];
    const rows=quotes.map(q=>{
      const plan=q._quote?.plans?.find(p=>p.recommended)||q._quote?.plans?.[0];
      const adj=q._adjustedPlans?.find(p=>p.recommended)||q._adjustedPlans?.[0];
      return [q._id,q._ts?.slice(0,10),q._submitterName,
        [q.clientFirstName,q.clientLastName].filter(Boolean).join(' ')||q.firstName,
        q.make,q.model,q.year,q.state,q._quote?.risk_tier,plan?.monthly,adj?.monthly||'',q._status
      ].map(v=>`"${v||''}"`).join(',');
    });
    const a=document.createElement('a');
    a.href='data:text/csv;charset=utf-8,'+encodeURIComponent([hdr.join(','),...rows].join('\n'));
    a.download=`autoquote_data_${Date.now()}.csv`; a.click();
    toast('CSV exported','ok');
  },
};

/* ═══════════════════════════════════════════════════════════
   REVIEW MODAL (Back Office)
   ═══════════════════════════════════════════════════════════ */
const Modal = {
  currentId: null,

  async open(id) {
    const all = await Store.getQuotes();
    const q = all.find(x=>x._id===id);
    if (!q) { toast('Quote not found','err'); return; }
    this.currentId = id;
    const quote    = q._quote||{};
    const allPlans = quote.plans||[];
    const selPlan  = q._selectedPlan || allPlans.find(p=>p.recommended) || allPlans[0];
    const adjPlan  = q._adjustedPlan || selPlan;

    document.getElementById('modal-qid').textContent = id;
    document.getElementById('modal-vehicle').textContent = quote.vehicle_summary||'—';

    /* Risk badge */
    const riskColor = quote.risk_tier==='high'?'var(--danger)':quote.risk_tier==='low'?'var(--success)':'var(--warning)';
    document.getElementById('modal-risk').innerHTML =
      `Risk: <strong style="color:${riskColor}">${(quote.risk_tier||'').toUpperCase()}</strong>
       ${quote.risk_tier==='high'?'<span style="font-size:11px;color:var(--danger)"> — Flagged for review</span>':''}`;

    document.getElementById('modal-client').textContent =
      [q.clientFirstName,q.clientLastName].filter(Boolean).join(' ')||q.firstName||'—';
    document.getElementById('modal-courtier').textContent =
      `${q._submitterName||q._submittedBy}${q._agency?' · '+q._agency:''}`;
    document.getElementById('modal-ai-note').textContent = quote.personalized_note||'';
    document.getElementById('modal-note').value   = q._boNote||'';
    document.getElementById('modal-status').value = q._status||'pending_review';

    document.getElementById('modal-driver-info').innerHTML = [
      `<div><strong>DOB:</strong> ${q.dob||'—'}</div>`,
      `<div><strong>License:</strong> ${q.licenseYear||'—'} · ${q.licenseState||'—'}</div>`,
      `<div><strong>Address:</strong> ${q.address||'—'}</div>`,
      `<div><strong>City/State:</strong> ${q.city||'—'}, ${q.state||'—'} ${q.zip||''}</div>`,
      `<div><strong>Mileage:</strong> ${q.mileage||'—'}</div>`,
      `<div><strong>Accidents:</strong> ${q.accidents||'0'}</div>`,
      `<div><strong>Violations:</strong> ${q.violations||'0'}</div>`,
      `<div><strong>SR-22:</strong> ${q.sr22||'no'}</div>`,
    ].join('');

    /* Plan selector + price override */
    document.getElementById('modal-plan-selector').innerHTML = allPlans.map((p,i)=>`
      <label style="display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--border);border-radius:var(--radius);cursor:pointer;margin-bottom:8px;background:${adjPlan?.id===p.id?'var(--blue-light)':'var(--bg)'}">
        <input type="radio" name="modal-plan-radio" value="${p.id}" ${adjPlan?.id===p.id?'checked':''} style="width:auto;accent-color:var(--blue)">
        <div style="flex:1">
          <div style="font-size:13px;font-weight:700">${p.name}</div>
          <div style="font-size:11px;color:var(--text-sec)">${p.tag||''} · ${p.coverages?.length||0} coverages · Ded: ${p.deductible}</div>
        </div>
        <div style="text-align:right">
          <div style="font-size:16px;font-weight:700;color:var(--blue)">$${p.monthly}<span style="font-size:11px;color:var(--text-sec)">/mo</span></div>
          <div style="font-size:10px;color:var(--text-ter)">AI estimate</div>
        </div>
      </label>`).join('');

    /* Price override for currently selected plan */
    this._refreshPriceInput(adjPlan || selPlan);

    /* When radio changes, refresh price input */
    document.querySelectorAll('input[name="modal-plan-radio"]').forEach(radio=>{
      radio.addEventListener('change', ()=>{
        const chosen = allPlans.find(p=>p.id===radio.value);
        if (chosen) this._refreshPriceInput(chosen);
        /* Re-style labels */
        document.querySelectorAll('label').forEach(lbl=>{
          const r = lbl.querySelector('input[type=radio]');
          if (r) lbl.style.background = r.checked ? 'var(--blue-light)' : 'var(--bg)';
        });
      });
    });

    document.getElementById('modal-pdf-btn').onclick  = ()=>this._downloadPDF(q);
    document.getElementById('modal-save-btn').onclick = ()=>this.save(q, allPlans);
    document.getElementById('review-modal').classList.add('show');
  },

  _refreshPriceInput(plan) {
    const wrap = document.getElementById('modal-price-override');
    if (!plan) { wrap.innerHTML=''; return; }
    wrap.innerHTML=`
      <div style="background:var(--bg-sec);border-radius:var(--radius);padding:14px 16px;border:1px solid var(--border)">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text-sec);margin-bottom:10px">
          <i class="ti ti-currency-dollar"></i> Price Override · ${plan.name}
        </div>
        <div style="display:flex;align-items:center;gap:12px">
          <div>
            <div style="font-size:10px;color:var(--text-ter);margin-bottom:3px">AI estimate</div>
            <div style="font-size:22px;font-weight:700;color:var(--text-ter)">$${plan.monthly}<span style="font-size:12px">/mo</span></div>
          </div>
          <i class="ti ti-arrow-right" style="color:var(--text-ter);font-size:18px"></i>
          <div style="flex:1">
            <div style="font-size:10px;color:var(--text-sec);margin-bottom:3px">Back Office price</div>
            <div style="display:flex;align-items:center;gap:6px">
              <span style="font-size:20px;font-weight:700;color:var(--blue)">$</span>
              <input type="number" id="override-price" value="${plan.monthly}" min="1" max="9999" step="1"
                style="width:100px;font-size:22px;font-weight:700;color:var(--blue);text-align:center;padding:6px 8px">
              <span style="font-size:14px;color:var(--text-sec)">/mo</span>
            </div>
            <div style="font-size:11px;color:var(--text-ter);margin-top:3px">Annual: $<span id="override-annual">${plan.annual}</span></div>
          </div>
        </div>
      </div>`;
    document.getElementById('override-price').addEventListener('input', e=>{
      const monthly = parseInt(e.target.value)||0;
      document.getElementById('override-annual').textContent = Math.round(monthly*11.5);
    });
  },

  _downloadPDF(q) {
    const effectivePlan = q._adjustedPlan || q._selectedPlan || q._quote?.plans?.[0];
    const effectiveQuote = effectivePlan
      ? {...q._quote, plans: q._quote?.plans?.map(p=> p.id===effectivePlan.id ? effectivePlan : p)}
      : q._quote;
    API.generatePDF(effectiveQuote||{}, q);
  },

  async save(q, allPlans) {
    const status  = document.getElementById('modal-status').value;
    const note    = document.getElementById('modal-note').value.trim();
    const radioEl = document.querySelector('input[name="modal-plan-radio"]:checked');
    const chosenId= radioEl?.value;
    const chosenPlan = allPlans.find(p=>p.id===chosenId) || q._selectedPlan;
    const newMonthly = parseInt(document.getElementById('override-price')?.value||chosenPlan?.monthly||0);
    const adjPlan = chosenPlan
      ? {...chosenPlan, monthly: newMonthly, annual: Math.round(newMonthly*11.5)}
      : null;

    const updated = {
      ...q,
      _status:       status,
      _boNote:       note,
      _adjustedPlan: adjPlan,
      _reviewedBy:   Auth.current()?.name,
      _reviewedAt:   new Date().toISOString(),
    };
    await Store.saveQuote(updated);

    const labels={approved:'✅ Approved',rejected:'❌ Rejected',pending_review:'Kept under review'};
    toast(labels[status]||'Saved','ok');
    this.close();
    BOQuotes.render(document.getElementById('bo-filter').value||'all');
    BODashboard.render();
  },

  close() {
    document.getElementById('review-modal').classList.remove('show');
    this.currentId=null;
  },
};

/* ── Helpers ── */
function statusBadge(status) {
  const map = {
    approved:       ['s-approved',  '✅ Approved'],
    pending_review: ['s-review',    '⚠ Under Review'],
    rejected:       ['s-rejected',  '❌ Rejected'],
  };
  const [cls, label] = map[status] || ['s-pending','⏳ Unknown'];
  return `<span class="status-badge ${cls}">${label}</span>`;
}

async function downloadPDF(id) {
  const all = await Store.getQuotes();
  const q = all.find(x=>x._id===id);
  if (!q) return;
  const effectivePlan = q._adjustedPlan || q._selectedPlan || q._quote?.plans?.[0];
  const quote = effectivePlan
    ? {...q._quote, plans: q._quote?.plans?.map(p=> p.id===effectivePlan.id ? effectivePlan : p)}
    : q._quote;
  API.generatePDF(quote||{}, q);
}

/* ── GLOBAL LOGIN HELPERS (called directly from HTML onclick) ── */
window.doLogin = function() {
  try {
    const u = (document.getElementById('login-user').value||'').trim();
    const p = document.getElementById('login-pass').value||'';
    if (!u || !p) {
      document.getElementById('login-err').style.display = 'block';
      document.getElementById('login-err').textContent = 'Please enter username and password.';
      return;
    }
    const user = Auth.login(u, p);
    if (!user) {
      document.getElementById('login-err').style.display = 'block';
      document.getElementById('login-err').textContent = 'Invalid username or password.';
      return;
    }
    document.getElementById('login-err').style.display = 'none';
    showApp(user);
  } catch(e) {
    console.error('Login error:', e);
    alert('Login error: ' + e.message);
  }
};

window.fillDemo = function(u, p) {
  document.getElementById('login-user').value = u;
  document.getElementById('login-pass').value = p;
  document.getElementById('login-user').focus();
};

window.boDelete = async function(id) {
  if (!confirm('Delete this quote?')) return;
  await Store.deleteQuote(id);
  await BOQuotes.render(document.getElementById('bo-filter')?.value || 'all');
  await BODashboard.render();
  toast('Quote deleted', 'ok');
};

/* ── INIT ── */
document.addEventListener('DOMContentLoaded', () => {
  try {
    /* Keyboard shortcut on password field */
    const passEl = document.getElementById('login-pass');
    if (passEl) passEl.addEventListener('keydown', e => { if (e.key === 'Enter') window.doLogin(); });

    /* Logout */
    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) logoutBtn.addEventListener('click', () => { Auth.logout(); showLogin(); });

    /* Nav links */
    document.querySelectorAll('.nav-link').forEach(link => {
      link.addEventListener('click', () => Router.go(link.dataset.page));
    });

    /* Wizard back */
    const wizBack = document.getElementById('wiz-back');
    if (wizBack) wizBack.addEventListener('click', () => Wizard.goBack());

    /* Back office filter */
    const boFilter = document.getElementById('bo-filter');
    if (boFilter) boFilter.addEventListener('change', e => BOQuotes.render(e.target.value));

    /* Back office export / clear */
    const boExport = document.getElementById('bo-export-btn');
    if (boExport) boExport.addEventListener('click', () => BOQuotes.exportCSV());
    const boClear = document.getElementById('bo-clear-btn');
    if (boClear) {
      boClear.style.display = 'none';   // disabled — would wipe the production DB
    }

    /* Modal close on overlay click */
    const modal = document.getElementById('review-modal');
    if (modal) modal.addEventListener('click', e => {
      if (e.target === modal) Modal.close();
    });

    boot();
  } catch(e) {
    console.error('Init error:', e);
  }
});

/* Safety net — if boot throws, at least the login screen is visible */
window.onerror = function(msg, src, line, col, err) {
  console.error('AutoQuote error:', msg, 'at', src, line+':'+col, err);
};
