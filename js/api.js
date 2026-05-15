/* =========================================================
   api.js – AutoQuote Pro
   All FREE, zero API keys required:
   • NHTSA    : https://vpic.nhtsa.dot.gov/api/ (US vehicle data)
   • Nominatim: https://nominatim.openstreetmap.org (geocoding)
   • Local engine : quotes computed 100% in JavaScript
   • jsPDF   : client-side PDF (MIT license, loaded from CDN)
   ========================================================= */

const API = (() => {

  /* ═══════════════════════════════════════════════════════
     NHTSA – US vehicle data  (no key needed)
  ═══════════════════════════════════════════════════════ */
  const NHTSA_BASE = 'https://vpic.nhtsa.dot.gov/api/vehicles';

  async function nhtsaFetch(path) {
    const sep = path.includes('?') ? '&' : '?';
    const r = await fetch(`${NHTSA_BASE}${path}${sep}format=json`);
    if (!r.ok) throw new Error('NHTSA API error');
    return r.json();
  }

  let _makesCache = null;
  async function getMakes() {
    if (_makesCache) return _makesCache;
    const d = await nhtsaFetch('/getallmakes');
    _makesCache = d.Results
      .map(m => ({ id: m.Make_ID, name: m.Make_Name }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return _makesCache;
  }

  async function getModels(make) {
    const d = await nhtsaFetch(`/getmodelsformake/${encodeURIComponent(make)}`);
    return d.Results.map(m => m.Model_Name).sort();
  }

  async function getModelsByYear(make, year) {
    try {
      const d = await nhtsaFetch(`/getmodelsformakeyear/make/${encodeURIComponent(make)}/modelyear/${year}`);
      return d.Results.map(m => m.Model_Name).sort();
    } catch { return getModels(make); }
  }

  async function decodeVIN(vin) {
    if (!vin || vin.length !== 17) throw new Error('VIN must be 17 characters');
    const d = await nhtsaFetch(`/decodevin/${vin.toUpperCase()}`);
    const map = {};
    (d.Results || []).forEach(r => {
      if (r.Value && r.Value !== 'Not Applicable' && r.Value !== '0') map[r.Variable] = r.Value;
    });
    return {
      make:   map['Make']   || '',
      model:  map['Model']  || '',
      year:   map['Model Year'] || '',
      type:   map['Vehicle Type'] || '',
      body:   map['Body Class'] || '',
      fuel:   map['Fuel Type - Primary'] || '',
      engine: map['Engine Number of Cylinders'] ? `${map['Engine Number of Cylinders']}-cylinder` : '',
      plant:  map['Plant City'] ? `${map['Plant City']}, ${map['Plant Country'] || ''}` : '',
      doors:  map['Doors'] || '',
      series: map['Series'] || '',
      trim:   map['Trim']  || '',
      raw:    map,
    };
  }

  /* ═══════════════════════════════════════════════════════
     Nominatim – address geocoding  (no key needed)
  ═══════════════════════════════════════════════════════ */
  /* US state name → 2-letter abbreviation */
  const STATE_ABBR = {
    'Alabama':'AL','Alaska':'AK','Arizona':'AZ','Arkansas':'AR','California':'CA',
    'Colorado':'CO','Connecticut':'CT','Delaware':'DE','District of Columbia':'DC',
    'Florida':'FL','Georgia':'GA','Hawaii':'HI','Idaho':'ID','Illinois':'IL',
    'Indiana':'IN','Iowa':'IA','Kansas':'KS','Kentucky':'KY','Louisiana':'LA',
    'Maine':'ME','Maryland':'MD','Massachusetts':'MA','Michigan':'MI','Minnesota':'MN',
    'Mississippi':'MS','Missouri':'MO','Montana':'MT','Nebraska':'NE','Nevada':'NV',
    'New Hampshire':'NH','New Jersey':'NJ','New Mexico':'NM','New York':'NY',
    'North Carolina':'NC','North Dakota':'ND','Ohio':'OH','Oklahoma':'OK','Oregon':'OR',
    'Pennsylvania':'PA','Rhode Island':'RI','South Carolina':'SC','South Dakota':'SD',
    'Tennessee':'TN','Texas':'TX','Utah':'UT','Vermont':'VT','Virginia':'VA',
    'Washington':'WA','West Virginia':'WV','Wisconsin':'WI','Wyoming':'WY',
  };

  async function searchAddress(query, countryCode = 'us') {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&addressdetails=1&countrycodes=${countryCode}&limit=6`,
      { headers: { 'Accept-Language': 'en', 'User-Agent': 'AutoQuotePro/1.0 (training)' } }
    );
    const data = await r.json();

    return data.map(p => {
      const a = p.address || {};

      /* Street: house number + road name */
      const street = [a.house_number, a.road].filter(Boolean).join(' ');

      /* City: try every Nominatim key that can hold a city */
      const city = a.city || a.town || a.village || a.municipality ||
                   a.hamlet || a.suburb || a.neighbourhood || '';

      /* State: convert full name → abbreviation */
      const stateFull = a.state || '';
      const state = STATE_ABBR[stateFull] ||
                    /* also try the ISO code field: "US-MA" → "MA" */
                    (a['ISO3166-2-lvl4'] || '').replace(/^US-/, '') ||
                    stateFull;

      const zip = a.postcode || '';

      /* Build a clean, readable label for the dropdown */
      const label = [street, city, state, zip].filter(Boolean).join(', ');

      return { label, street, city, state, zip,
               lat: parseFloat(p.lat), lon: parseFloat(p.lon) };
    }).filter(p => p.label); /* drop results with no usable address */
  }

  /* ═══════════════════════════════════════════════════════
     LOCAL PRICING ENGINE
     100% JavaScript – no network call, no API key.
     Factor-based actuarial model using public NAIC data
     ranges. FOR TRAINING PURPOSES ONLY.
  ═══════════════════════════════════════════════════════ */

  /* Base monthly premiums (USD national average) */
  const BASE = { liability: 72, standard: 128, premium: 196 };

  /* State rate index – relative to national avg = 1.0
     Derived from NAIC public auto insurance report averages */
  const STATE_FACTOR = {
    AK:1.12, AL:1.05, AR:0.97, AZ:1.15, CA:1.28, CO:1.09, CT:1.22,
    DC:1.31, DE:1.18, FL:1.35, GA:1.14, HI:0.92, IA:0.84, ID:0.88,
    IL:1.13, IN:0.96, KS:0.91, KY:1.08, LA:1.42, MA:1.19, MD:1.21,
    ME:0.82, MI:1.48, MN:0.95, MO:1.01, MS:1.07, MT:0.90, NC:0.88,
    ND:0.85, NE:0.89, NH:0.86, NJ:1.38, NM:1.03, NV:1.24, NY:1.41,
    OH:0.93, OK:1.06, OR:1.02, PA:1.07, RI:1.29, SC:1.04, SD:0.83,
    TN:0.99, TX:1.17, UT:1.00, VA:0.91, VT:0.80, WA:1.05, WI:0.87,
    WV:1.02, WY:0.88,
  };

  /* ── Individual risk factors ── */

  function stateFactor(state) {
    return STATE_FACTOR[state] || 1.0;
  }

  function vehicleAgeFactor(year) {
    const age = new Date().getFullYear() - parseInt(year || 2015);
    if (age <= 1)  return 1.30;
    if (age <= 3)  return 1.18;
    if (age <= 6)  return 1.05;
    if (age <= 10) return 0.95;
    if (age <= 15) return 0.82;
    return 0.70;
  }

  function fuelFactor(fuel) {
    const f = (fuel || '').toLowerCase();
    if (f.includes('electric'))  return 1.13;
    if (f.includes('plug'))      return 1.08;
    if (f.includes('hybrid'))    return 1.04;
    if (f.includes('diesel'))    return 1.02;
    return 1.0;
  }

  function bodyFactor(body) {
    const b = (body || '').toLowerCase();
    if (b.includes('sport') || b.includes('coupe') || b.includes('convert')) return 1.18;
    if (b.includes('suv')   || b.includes('cross'))  return 1.06;
    if (b.includes('pickup')|| b.includes('truck'))  return 1.03;
    if (b.includes('van')   || b.includes('mini'))   return 0.97;
    return 1.0;
  }

  function makeFactor(make) {
    const m = (make || '').toLowerCase();
    const luxury  = ['bmw','mercedes','audi','lexus','porsche','tesla','cadillac','lincoln','genesis','maserati','jaguar','land rover','bentley','rolls'];
    const sporty  = ['dodge challenger','dodge charger','chevrolet camaro','ford mustang','corvette','subaru wrx','mitsubishi lancer'];
    const economy = ['honda','toyota','subaru','mazda','hyundai','kia','nissan','volkswagen','mitsubishi','dacia','suzuki'];
    if (luxury.some(l  => m.includes(l))) return 1.22;
    if (sporty.some(s  => m.includes(s))) return 1.14;
    if (economy.some(e => m.includes(e))) return 0.95;
    return 1.0;
  }

  function ageFactor(dob) {
    if (!dob) return 1.0;
    const age = Math.floor((Date.now() - new Date(dob)) / 31557600000);
    if (age < 20)  return 1.78;
    if (age < 23)  return 1.46;
    if (age < 25)  return 1.28;
    if (age < 30)  return 1.10;
    if (age < 65)  return 1.00;
    if (age < 75)  return 1.08;
    return 1.18;
  }

  function genderFactor(gender, dob) {
    const age = dob ? Math.floor((Date.now() - new Date(dob)) / 31557600000) : 30;
    if (age >= 25) return 1.0; // gap closes after 25
    return (gender === 'M') ? 1.08 : 1.0;
  }

  function maritalFactor(marital) {
    return (marital === 'married') ? 0.94 : 1.0;
  }

  function mileageFactor(mileage) {
    if (mileage === '<5k')    return 0.82;
    if (mileage === '5-10k')  return 0.92;
    if (mileage === '10-20k') return 1.00;
    if (mileage === '>20k')   return 1.18;
    return 1.0;
  }

  function useFactor(use) {
    if (use === 'business') return 1.16;
    if (use === 'commute')  return 1.05;
    return 1.0;
  }

  function parkingFactor(parking) {
    if (parking === 'garage')   return 0.94;
    if (parking === 'driveway') return 0.97;
    if (parking === 'carport')  return 0.98;
    return 1.06;
  }

  function historyFactor(accidents, violations, sr22) {
    let f = 1.0;
    if (accidents === '1')        f *= 1.28;
    if (accidents === '2')        f *= 1.55;
    if (accidents === '3+')       f *= 1.92;
    if (violations === '1_minor') f *= 1.12;
    if (violations === '2_minor') f *= 1.28;
    if (violations === 'major')   f *= 1.68;
    if (sr22 === 'yes')           f *= 1.35;
    return f;
  }

  function licensedFactor(years) {
    if (years === '<1')  return 1.38;
    if (years === '1-3') return 1.18;
    if (years === '3-10')return 1.05;
    return 1.0;
  }

  function deductibleFactor(deductible) {
    if (deductible === '250')  return 1.12;
    if (deductible === '500')  return 1.00;
    if (deductible === '1000') return 0.88;
    if (deductible === '2000') return 0.76;
    return 1.0;
  }

  /* Discounts – returns list of labels and combined multiplier */
  function computeDiscounts(f) {
    const list = [];
    let mult = 1.0;

    if (f.marital === 'married')
      { list.push('Married Driver (-6%)'); mult *= 0.94; }

    if (f.accidents === '0' && (f.violations === '0' || !f.violations))
      { list.push('Clean Driving Record (-8%)'); mult *= 0.92; }

    if (f.mileage === '<5k')
      { list.push('Low Mileage (-10%)'); mult *= 0.90; }

    if (f.parking === 'garage')
      { list.push('Garaged Vehicle (-4%)'); mult *= 0.96; }

    if (f.goodStudent === 'yes')
      { list.push('Good Student (-5%)'); mult *= 0.95; }

    if (['2','3','4+'].includes(f.vehicleCount))
      { list.push('Multi-Vehicle (-7%)'); mult *= 0.93; }

    if (f.currentInsurer && f.currentInsurer !== 'Never insured')
      { list.push('Prior Insurance (-3%)'); mult *= 0.97; }

    if ((f.extraCoverage || '').includes('roadside'))
      { list.push('Bundled Roadside (-2%)'); mult *= 0.98; }

    const age = f.dob ? Math.floor((Date.now() - new Date(f.dob)) / 31557600000) : 0;
    if (age >= 55 && age < 70)
      { list.push('Mature Driver (-5%)'); mult *= 0.95; }

    if (f.yearsLicensed === '10+')
      { list.push('Experienced Driver (-4%)'); mult *= 0.96; }

    return { list, mult };
  }

  function getRiskTier(totalFactor) {
    if (totalFactor < 0.90) return 'low';
    if (totalFactor < 1.30) return 'medium';
    return 'high';
  }

  function buildNote(f, tier) {
    const parts = [];
    if (tier === 'low')    parts.push('Your profile presents a low-risk profile — you qualify for our best available rates.');
    if (tier === 'medium') parts.push('Your profile presents moderate risk. Standard coverage offers the best value for your situation.');
    if (tier === 'high')   parts.push('Several elevated risk factors affect your premium. Improving your record over time will reduce costs.');

    const age = f.dob ? Math.floor((Date.now() - new Date(f.dob)) / 31557600000) : null;
    if (age && age < 25)          parts.push('Rates for drivers under 25 typically improve significantly after age 25.');
    if (f.accidents && f.accidents !== '0') parts.push(`${f.accidents} prior accident(s) on record are the main driver of your surcharge.`);
    if (f.violations === 'major') parts.push('Major violations carry a surcharge that typically clears after 3–5 years.');
    if (f.mileage === '<5k')      parts.push('Your low annual mileage qualifies you for a usage-based discount.');
    if (f.mileage === '>20k')     parts.push('High annual mileage increases statistical exposure — consider telematics programs.');
    if (f.parking === 'street')   parts.push('Street parking increases theft and vandalism exposure slightly.');
    if (f.sr22 === 'yes')         parts.push('SR-22 filing is included and factored into your rate.');

    return parts.slice(0, 2).join(' ');
  }

  /* ── Main quote function (returns a Promise, same interface as the old Claude call) ── */
  function generateQuote(f) {
    return new Promise(resolve => {

      // All risk multipliers
      const sF  = stateFactor(f.state);
      const vaF = vehicleAgeFactor(f.year);
      const fuF = fuelFactor(f.fuelType);
      const boF = bodyFactor(f.bodyStyle);
      const maF = makeFactor(f.make);
      const aF  = ageFactor(f.dob);
      const gF  = genderFactor(f.gender, f.dob);
      const mrF = maritalFactor(f.marital);
      const miF = mileageFactor(f.mileage);
      const uF  = useFactor(f.vehicleUse);
      const pkF = parkingFactor(f.parking);
      const hiF = historyFactor(f.accidents, f.violations, f.sr22);
      const liF = licensedFactor(f.yearsLicensed);
      const deF = deductibleFactor(f.deductible);

      const { list: discountList, mult: discMult } = computeDiscounts(f);

      // Combined factor (liability uses simpler set – no vehicle value factors)
      const liabilityFactor = sF * aF * gF * mrF * uF * hiF * liF * discMult;
      const fullFactor      = sF * vaF * fuF * boF * maF * aF * gF * mrF *
                              miF * uF * pkF * hiF * liF * deF * discMult;

      const plans = [
        {
          id: 'liability',
          name: 'Liability Only',
          tag: 'State minimum coverage',
          recommended: false,
          deductible: 'N/A',
          coverages: [
            'Bodily Injury Liability ($25k/$50k)',
            'Property Damage Liability ($25k)',
            'Uninsured Motorist Coverage',
            'Medical Payments ($2,000)',
          ],
        },
        {
          id: 'standard',
          name: 'Standard',
          tag: 'Most popular · Best value',
          recommended: true,
          deductible: f.deductible ? `$${f.deductible}` : '$500',
          coverages: [
            'Bodily Injury Liability ($100k/$300k)',
            'Property Damage Liability ($100k)',
            'Collision Coverage',
            'Comprehensive Coverage',
            'Uninsured / Underinsured Motorist',
            'Medical Payments ($10,000)',
          ],
        },
        {
          id: 'premium',
          name: 'Full Coverage Plus',
          tag: 'Maximum protection',
          recommended: false,
          deductible: f.deductible ? `$${Math.max(250, (parseInt(f.deductible) || 500) - 250)}` : '$250',
          coverages: [
            'Bodily Injury Liability ($300k/$500k)',
            'Property Damage Liability ($300k)',
            'Collision Coverage',
            'Comprehensive Coverage',
            'Uninsured / Underinsured Motorist',
            'Medical Payments ($25,000)',
            'Rental Reimbursement ($50/day)',
            'Roadside Assistance 24/7',
            'Gap Coverage',
            'New Car Replacement (≤2 yrs old)',
          ],
        },
      ];

      // Compute prices
      plans[0].monthly = Math.round(Math.max(30, BASE.liability * liabilityFactor));
      plans[1].monthly = Math.round(Math.max(plans[0].monthly + 20, BASE.standard  * fullFactor));
      plans[2].monthly = Math.round(Math.max(plans[1].monthly + 25, BASE.premium   * fullFactor * 1.08));

      plans.forEach(p => { p.annual = Math.round(p.monthly * 11.5); });

      // Shift recommendation based on coverage goal
      if (f.coverageGoal === 'price') {
        plans[0].recommended = true;
        plans[1].recommended = false;
      } else if (f.coverageGoal === 'protection') {
        plans[1].recommended = false;
        plans[2].recommended = true;
      }

      // Financed / leased vehicles need at least standard
      if ((f.ownership === 'financed' || f.ownership === 'leased') && f.coverageGoal !== 'protection') {
        plans[0].recommended = false;
        plans[1].recommended = true;
        plans[1].tag = 'Required for financed / leased vehicles';
      }

      const tier = getRiskTier(fullFactor);

      resolve({
        vehicle_summary:   `${f.year || ''} ${f.make || ''} ${f.model || ''}`.trim() || 'Your Vehicle',
        risk_tier:         tier,
        personalized_note: buildNote(f, tier),
        plans,
        discounts_applied: discountList.length ? discountList : ['No additional discounts applied'],
        disclaimer:        'FOR TRAINING PURPOSES ONLY. Not a real insurance quote. All prices are simulated.',
        _factors: {
          state:     +sF.toFixed(3),
          vehicle:   +(vaF * fuF * boF * maF).toFixed(3),
          driver:    +(aF * gF * mrF).toFixed(3),
          usage:     +(miF * uF * pkF).toFixed(3),
          history:   +hiF.toFixed(3),
          discounts: +discMult.toFixed(3),
          total:     +fullFactor.toFixed(3),
        },
      });
    });
  }

  /* ═══════════════════════════════════════════════════════
     PDF GENERATION – jsPDF (MIT license, loaded from CDN)
     Layout: A4 landscape (297×210mm) — more room per column
  ═══════════════════════════════════════════════════════ */
  function generatePDF(quote, formData) {
    if (!window.jspdf) { alert('PDF library not loaded yet. Please wait a moment and try again.'); return; }
    const { jsPDF } = window.jspdf;

    /* Landscape A4: width=297mm, height=210mm — gives ~82mm per plan column */
    const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
    const W = 297, H = 210, M = 14;
    const INNER = W - M * 2;   // 269mm usable width
    const PAD   = 4;            // inner text padding per card side

    /* ── helpers ── */
    const txt = (str, x, y, opts) => doc.text(String(str||''), x, y, opts||{});
    const wrap = (str, maxW) => doc.splitTextToSize(String(str||''), maxW);
    const setF = (size, style, r, g, b) => {
      doc.setFontSize(size);
      doc.setFont('helvetica', style || 'normal');
      if (r !== undefined) doc.setTextColor(r, g, b);
    };

    /* ── HEADER ── */
    doc.setFillColor(29, 78, 216);
    doc.rect(0, 0, W, 28, 'F');

    // Logo area (white shield icon approximation via filled circle)
    doc.setFillColor(255,255,255);
    doc.circle(M + 5, 14, 5, 'F');
    doc.setFillColor(29,78,216);
    doc.circle(M + 5, 14, 3.2, 'F');

    setF(18, 'bold', 255, 255, 255);
    txt('AutoQuote Pro', M + 14, 12);
    setF(8, 'normal', 255, 255, 255);
    txt('Auto Insurance Quote Simulation  —  FOR TRAINING PURPOSES ONLY', M + 14, 19);
    txt(`Generated: ${new Date().toLocaleDateString('en-US', { dateStyle: 'full' })}`, M + 14, 25);

    // Quote ID top-right
    setF(7, 'normal', 200, 220, 255);
    txt(`Quote ID: ${formData._id||'—'}`, W - M - 50, 19);
    txt(`State: ${formData.state||'—'}`, W - M - 50, 25);

    /* ── VEHICLE + RISK BADGE ── */
    let y = 38;
    setF(14, 'bold', 20, 20, 20);
    txt(quote.vehicle_summary || 'Your Vehicle', M, y);

    const tc = quote.risk_tier === 'low' ? [22,163,74] : quote.risk_tier === 'high' ? [220,38,38] : [217,119,6];
    const tbg = quote.risk_tier === 'low' ? [240,253,244] : quote.risk_tier === 'high' ? [254,242,242] : [255,251,235];
    const riskLabel = `  ${(quote.risk_tier||'medium').toUpperCase()} RISK  `;
    setF(7, 'bold', ...tc);
    const riskW = doc.getTextWidth(riskLabel) + 2;
    doc.setFillColor(...tbg); doc.setDrawColor(...tc); doc.setLineWidth(0.3);
    doc.roundedRect(M + 80, y - 5.5, riskW + 2, 7, 1, 1, 'FD');
    txt(riskLabel, M + 82, y - 0.5);

    /* ── DRIVER INFO BOX ── */
    y += 5;
    const infoH = 22;
    doc.setFillColor(249,250,251); doc.setDrawColor(220,220,220); doc.setLineWidth(0.2);
    doc.roundedRect(M, y, INNER, infoH, 2, 2, 'FD');

    setF(7, 'bold', 29, 78, 216);
    txt('DRIVER INFORMATION', M + PAD, y + 6);

    setF(8, 'normal', 50, 50, 50);
    const col1x = M + PAD, col2x = M + INNER/2;
    const infoRows = [
      [`Name: ${formData.firstName||''} ${formData.lastName||''}`,
       `DOB: ${formData.dob||'—'}   License Year: ${formData.licenseYear||'—'}   License State: ${formData.licenseState||'—'}`],
      [`Address: ${[formData.address, formData.city, formData.state, formData.zip].filter(Boolean).join(', ')||'—'}`,
       `Mileage: ${formData.mileage||'—'}   Accidents (5yr): ${formData.accidents||'0'}   Violations: ${formData.violations||'None'}`],
    ];
    infoRows.forEach((row, ri) => {
      txt(row[0], col1x, y + 11 + ri * 5.5, { maxWidth: INNER/2 - 8 });
      txt(row[1], col2x, y + 11 + ri * 5.5, { maxWidth: INNER/2 - 4 });
    });

    /* ── COVERAGE OPTIONS ── */
    y += infoH + 6;
    setF(10, 'bold', 20, 20, 20);
    txt('COVERAGE OPTIONS', M, y);
    y += 5;

    /* Three equal columns with 4mm gap each side */
    const GAP   = 5;
    const planW = (INNER - GAP * 2) / 3;   // ~86mm each — plenty of room
    const textW = planW - PAD * 2;          // ~78mm for text

    /* Pre-compute wrapped coverages to know max card height */
    const allWrapped = (quote.plans||[]).map(plan =>
      (plan.coverages||[]).map(c => wrap('• ' + c, textW - 2))
    );
    const maxCovLines = Math.max(...allWrapped.map(pw => pw.reduce((s,l) => s + l.length, 0)));
    const BADGE_H = 6;
    const HEADER_BLOCK = 44;  // name + tag + price + deductible + divider
    const COV_BLOCK    = maxCovLines * 4.5 + 4;
    const cardH        = HEADER_BLOCK + COV_BLOCK;

    (quote.plans||[]).forEach((plan, i) => {
      const x  = M + i * (planW + GAP);
      const wrapped = allWrapped[i];
      let yy = y;

      /* Recommended badge ABOVE the card */
      if (plan.recommended) {
        doc.setFillColor(29, 78, 216);
        doc.roundedRect(x, yy, planW, BADGE_H, 1.5, 1.5, 'F');
        setF(7, 'bold', 255, 255, 255);
        txt('★  RECOMMENDED', x + planW / 2, yy + 4, { align: 'center' });
        yy += BADGE_H;
      }

      /* Card background */
      const bgR = plan.recommended ? [235,244,255] : [249,250,251];
      const brR = plan.recommended ? [29,78,216]   : [210,210,210];
      doc.setFillColor(...bgR);
      doc.setDrawColor(...brR);
      doc.setLineWidth(plan.recommended ? 0.6 : 0.2);
      doc.roundedRect(x, yy, planW, cardH, 2, 2, 'FD');

      /* Plan name */
      setF(10, 'bold', 20, 20, 20);
      txt(plan.name, x + PAD, yy + 8);

      /* Tag line */
      setF(7, 'normal', 120, 120, 120);
      txt(plan.tag||'', x + PAD, yy + 13.5);

      /* Price */
      setF(22, 'bold', 29, 78, 216);
      txt(`$${plan.monthly}`, x + PAD, yy + 25);
      const priceW = doc.getTextWidth(`$${plan.monthly}`);
      setF(8, 'normal', 140, 140, 140);
      txt('/mo', x + PAD + priceW + 1, yy + 25);

      /* Annual & deductible */
      setF(7.5, 'normal', 140, 140, 140);
      txt(`$${plan.annual}/year`, x + PAD, yy + 31);
      txt(`Deductible: ${plan.deductible}`, x + PAD, yy + 36.5);

      /* Divider */
      doc.setDrawColor(210, 210, 210); doc.setLineWidth(0.2);
      doc.line(x + PAD, yy + 39, x + planW - PAD, yy + 39);

      /* Coverage items — wrapped */
      setF(7.5, 'normal', 55, 55, 55);
      let cy = yy + 44;
      wrapped.forEach(lines => {
        lines.forEach(line => {
          txt(line, x + PAD, cy);
          cy += 4.5;
        });
      });
    });

    y += cardH + BADGE_H + 8;

    /* ── DISCOUNTS ── */
    if (quote.discounts_applied?.length && quote.discounts_applied[0] !== 'No additional discounts applied') {
      setF(8, 'bold', 20, 20, 20);
      txt('DISCOUNTS APPLIED:', M, y); y += 5;
      setF(8, 'normal', 22, 163, 74);
      const discLines = wrap(quote.discounts_applied.join('   ·   '), INNER);
      discLines.forEach(line => { txt(line, M, y); y += 4.8; });
      y += 3;
    }

    /* ── UNDERWRITING NOTE ── */
    if (quote.personalized_note) {
      setF(8, 'italic', 110, 110, 110);
      const noteLines = wrap(quote.personalized_note, INNER);
      noteLines.forEach(line => { txt(line, M, y); y += 4.5; });
    }

    /* ── FACTOR BREAKDOWN (small table bottom-left) ── */
    if (quote._factors) {
      const fx = quote._factors;
      const tblY = H - 34, tblX = M;
      setF(7, 'bold', 120, 120, 120);
      txt('RATING FACTORS (training reference)', tblX, tblY);
      const cols = [
        ['State', fx.state], ['Vehicle', fx.vehicle], ['Driver', fx.driver],
        ['Usage', fx.usage], ['History', fx.history], ['Discounts', fx.discounts], ['Total', fx.total],
      ];
      cols.forEach((col, ci) => {
        const cx = tblX + ci * 36;
        doc.setFillColor(ci === 6 ? 235 : 245, ci === 6 ? 244 : 245, ci === 6 ? 255 : 245);
        doc.roundedRect(cx, tblY + 2, 33, 9, 1, 1, 'F');
        setF(6.5, 'normal', 120, 120, 120);
        txt(col[0], cx + 2, tblY + 7);
        const val = parseFloat(col[1]);
        const vColor = val > 1.15 ? [200,50,50] : val < 0.92 ? [22,140,60] : [50,50,100];
        setF(7, 'bold', ...vColor);
        txt(`×${val.toFixed(3)}`, cx + 2, tblY + 13);
      });
    }

    /* ── DISCLAIMER FOOTER ── */
    doc.setFillColor(254, 242, 242);
    doc.rect(0, H - 14, W, 14, 'F');
    setF(7.5, 'bold', 185, 28, 28);
    txt('⚠  TRAINING SIMULATION — NOT A REAL INSURANCE POLICY', M, H - 8);
    setF(7, 'normal', 185, 28, 28);
    txt(quote.disclaimer||'', M + 120, H - 8);

    doc.save(`AutoQuote_${formData._id||Date.now()}.pdf`);
  }

  /* ── Public surface ── */
  return { getMakes, getModels, getModelsByYear, decodeVIN, searchAddress, generateQuote, generatePDF };

})();
