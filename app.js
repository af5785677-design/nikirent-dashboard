(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const COLORS = ["#587cac","#8a83bd","#d49b4b","#4c9b88","#7f9db7","#b47c86","#91a56f","#a28cbe"];
  const HOUSEHOLD = "🔧быт.вопрос";
  let data = Array.isArray(window.NIKI_SEED) ? window.NIKI_SEED.map(x => ({...x})) : [];
  let sourceName = "исходный Excel";
  let chart = null;
  let toastTimer = null;

  const clean = v => String(v ?? "").replace(/\u00a0/g," ").trim();
  const norm = v => clean(v).toLocaleLowerCase("ru-RU");
  const dateObj = value => {
    if (!value) return null;
    if (value instanceof Date && !isNaN(value)) return value;
    const s = clean(value);
    let m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
    if (m) return new Date(+m[3], +m[2]-1, +m[1]);
    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return new Date(+m[1], +m[2]-1, +m[3]);
    const d = new Date(s);
    return isNaN(d) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
  };
  const iso = d => d ? `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}` : "";
  const fmtDate = s => { const d=dateObj(s); return d ? d.toLocaleDateString("ru-RU",{day:"2-digit",month:"2-digit",year:"numeric"}) : "—"; };
  const today = () => { const d=new Date(); return new Date(d.getFullYear(),d.getMonth(),d.getDate()); };
  const daysOpen = row => { const d=dateObj(row.date); return d ? Math.max(0,Math.floor((today()-d)/86400000)) : null; };
  const monthKey = s => { const d=dateObj(s); return d ? `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}` : ""; };
  const monthLabel = key => { const [y,m]=key.split("-").map(Number); return new Date(y,m-1,1).toLocaleDateString("ru-RU",{month:"long",year:"numeric"}); };
  const escapeHtml = s => clean(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function notify(message, error=false) {
    const el=$("toast"); el.textContent=message; el.classList.toggle("error",error); el.classList.add("show");
    clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove("show"),4200);
  }
  function openIssues() {
    return data.filter(r => clean(r.category)===HOUSEHOLD && norm(r.status)!=="решен")
      .sort((a,b)=>(dateObj(a.date)?.getTime() ?? -Infinity)-(dateObj(b.date)?.getTime() ?? -Infinity));
  }
  function monthsAvailable() {
    const set=new Set(data.map(r=>monthKey(r.date)).filter(Boolean));
    const t=today(); set.add(`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,"0")}`);
    return [...set].sort();
  }
  function selectedMonth(){ return $("monthSelect").value; }
  function fillMonths(preferred) {
    const select=$("monthSelect"), months=monthsAvailable();
    select.innerHTML=months.map(k=>`<option value="${k}">${monthLabel(k)}</option>`).join("");
    const target=preferred && months.includes(preferred) ? preferred : (data.map(r=>monthKey(r.date)).filter(Boolean).sort().at(-1) || months.at(-1));
    select.value=target || "";
  }
  function monthRows(key) {
    const t=today(), current=`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,"0")}`;
    return data.filter(r=>monthKey(r.date)===key && (key!==current || (dateObj(r.date) && dateObj(r.date)<=t)));
  }
  function renderStats() {
    const key=selectedMonth(), rows=monthRows(key), total=rows.length;
    const counts=new Map();
    rows.forEach(r=>{const cat=clean(r.category)||"Без категории"; counts.set(cat,(counts.get(cat)||0)+1);});
    const sorted=[...counts.entries()].sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0],"ru"));
    const household=rows.filter(r=>clean(r.category)===HOUSEHOLD).length;
    const allOpen=openIssues();
    $("totalKpi").textContent=total;
    $("categoryKpi").textContent=sorted.length;
    $("openKpi").textContent=allOpen.length;
    const ages=allOpen.map(daysOpen).filter(x=>x!==null);
    $("oldestKpi").textContent=ages.length ? Math.max(...ages) : "—";
    $("periodHint").textContent=key===`${today().getFullYear()}-${String(today().getMonth()+1).padStart(2,"0")}` ? "С 1-го числа по сегодня" : "Полный календарный месяц";
    $("monthTotalBadge").textContent=`${total} ${plural(total,"обращение","обращения","обращений")}`;
    $("householdMonth").textContent=household;
    $("householdShare").textContent=total ? `${(household/total*100).toFixed(1).replace(".",",")}%` : "0%";
    $("datasetCount").textContent=`${data.length} ${plural(data.length,"запись","записи","записей")}`;
    $("topCategory").textContent=sorted.length ? sorted[0][0] : "Нет обращений";
    $("topCategoryShare").textContent=sorted.length ? `${(sorted[0][1]/total*100).toFixed(1).replace(".",",")}% от всех обращений` : "Нет данных";
    const t=today(), isCurrent=key===`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,"0")}`;
    $("periodNote").textContent=isCurrent ? `Текущий месяц учитывается с 1 по ${t.toLocaleDateString("ru-RU",{day:"numeric",month:"long"})}.` : "Для завершённого месяца учтены все доступные записи.";
    renderChart(sorted,total);
    $("categoryList").innerHTML=sorted.map(([name,count],i)=>`<div class="category-item"><span class="cat-name"><i class="cat-dot" style="background:${COLORS[i%COLORS.length]}"></i><span>${escapeHtml(name)}</span></span><strong>${count} · ${(count/total*100).toFixed(1).replace(".",",")}%</strong></div>`).join("");
  }
  function renderChart(sorted,total) {
    const canvas=$("categoryChart"), empty=$("emptyChart");
    if (chart) { chart.destroy(); chart=null; }
    if (!sorted.length || !window.Chart) { canvas.classList.toggle("hidden",!sorted.length); empty.classList.toggle("hidden",!!sorted.length); return; }
    canvas.classList.remove("hidden"); empty.classList.add("hidden");
    chart=new Chart(canvas,{type:"bar",data:{labels:sorted.map(x=>x[0]),datasets:[{data:sorted.map(x=>x[1]),backgroundColor:sorted.map((_,i)=>COLORS[i%COLORS.length]),borderRadius:5,borderSkipped:false,maxBarThickness:20}]},options:{indexAxis:"y",responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{backgroundColor:"#1d3557",padding:10,callbacks:{label:c=>` ${c.raw} · ${(c.raw/total*100).toFixed(1)}%`}}},scales:{x:{beginAtZero:true,ticks:{precision:0,color:"#9aa5b5",font:{size:10}},grid:{color:"#f0f2f6"},border:{display:false}},y:{ticks:{color:"#64748b",font:{size:10}},grid:{display:false},border:{display:false}}}}});
  }
  function populateFilters() {
    const apartments=[...new Set(openIssues().map(r=>clean(r.apartment)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ru"));
    const assignees=[...new Set(openIssues().map(r=>clean(r.responsible)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ru"));
    const a=$("apartmentFilter"), r=$("assigneeFilter"), oldA=a.value, oldR=r.value;
    a.innerHTML='<option value="">Все апартаменты</option>'+apartments.map(x=>`<option>${escapeHtml(x)}</option>`).join("");
    r.innerHTML='<option value="">Все ответственные</option>'+assignees.map(x=>`<option>${escapeHtml(x)}</option>`).join("");
    if(apartments.includes(oldA)) a.value=oldA; if(assignees.includes(oldR)) r.value=oldR;
  }
  function renderIssues() {
    const all=openIssues(), apartment=$("apartmentFilter").value, assignee=$("assigneeFilter").value, status=$("statusFilter").value;
    const filtered=all.filter(r=>{
      if(apartment && clean(r.apartment)!==apartment) return false;
      if(assignee && clean(r.responsible)!==assignee) return false;
      const s=norm(r.status);
      if(status==="blank" && s!=="") return false;
      if(status==="отложен" && s!=="отложен") return false;
      if(status==="other" && (s===""||s==="отложен")) return false;
      return true;
    });
    $("issueCount").textContent=all.length;
    $("issuesBody").innerHTML=filtered.map(r=>{
      const age=daysOpen(r), old=age!==null&&age>30, s=clean(r.status);
      const badge=s ? `<span class="status ${norm(s)==="отложен"?"postponed":""}">${escapeHtml(s)}</span>` : '<span class="status blank">Не указан</span>';
      return `<tr class="${old?"old-row":""}"><td>${fmtDate(r.date)}</td><td>${escapeHtml(r.apartment)||"—"}</td><td class="problem-cell">${escapeHtml(r.problem)||"—"}</td><td>${escapeHtml(r.responsible)||"—"}</td><td>${badge}</td><td><span class="age ${old?"old":""}">${age===null?"—":age+" дн."}</span></td></tr>`;
    }).join("");
    $("emptyIssues").classList.toggle("hidden",filtered.length>0);
    $("visibleIssues").textContent=`Показано ${filtered.length} из ${all.length}`;
  }
  function renderAll() {
    $("todayLabel").textContent=today().toLocaleDateString("ru-RU",{weekday:"short",day:"numeric",month:"short",year:"numeric"});
    renderStats(); populateFilters(); renderIssues();
  }
  function plural(n,one,few,many){const m=n%100, k=n%10;return m>=11&&m<=14?many:k===1?one:k>=2&&k<=4?few:many;}

  function parseExcelDate(v, cellType) {
    if(v instanceof Date) return iso(v);
    if(typeof v==="number" && window.XLSX) {
      const p=XLSX.SSF.parse_date_code(v);
      if(p) return `${p.y}-${String(p.m).padStart(2,"0")}-${String(p.d).padStart(2,"0")}`;
    }
    const d=dateObj(v); return d?iso(d):"";
  }
  function headerIndex(headers, aliases) {
    const normalized=headers.map(h=>norm(h).replace(/[ё]/g,"е"));
    for(let i=0;i<normalized.length;i++) if(aliases.some(a=>normalized[i].includes(a))) return i;
    return -1;
  }
  function parseWorkbook(arrayBuffer, fileName) {
    if(!window.XLSX) throw new Error("Не удалось загрузить модуль чтения Excel. Проверьте подключение к интернету и обновите страницу.");
    const wb=XLSX.read(arrayBuffer,{type:"array",cellDates:true});
    if(!wb.SheetNames.length) throw new Error("В файле не найден лист с данными.");
    let found=null;
    for(const sheetName of wb.SheetNames){
      const ws=wb.Sheets[sheetName], rows=XLSX.utils.sheet_to_json(ws,{header:1,defval:"",raw:true});
      for(let i=0;i<Math.min(rows.length,20);i++){
        const h=rows[i].map(clean);
        const date=headerIndex(h,["дата поступления","дата вопроса","дата обращения","дата"]);
        const cat=headerIndex(h,["категория"]);
        if(date>=0&&cat>=0){found={rows,headerRow:i,headers:h};break;}
      }
      if(found) break;
    }
    if(!found) throw new Error("Не найдена строка заголовков. Нужны колонки с датой поступления и категорией.");
    const h=found.headers;
    const idx={
      date:headerIndex(h,["дата поступления","дата вопроса","дата обращения","дата"]),
      apartment:headerIndex(h,["квартира","апартамент","объект","дом"]),
      problem:headerIndex(h,["коротко суть","суть вопроса","проблема","вопрос"]),
      category:headerIndex(h,["категория"]),
      responsible:headerIndex(h,["ответственный","кому передали","исполнитель"]),
      status:headerIndex(h,["статус"]),
      decisionDate:headerIndex(h,["дата решения"])
    };
    const result=[], invalid=[];
    for(let i=found.headerRow+1;i<found.rows.length;i++){
      const row=found.rows[i]||[];
      const date=parseExcelDate(row[idx.date]);
      const category=idx.category>=0?clean(row[idx.category]):"";
      if(!date && !category && row.every(v=>clean(v)==="")) continue;
      if(!date){invalid.push(i+1);continue;}
      result.push({date,apartment:idx.apartment>=0?clean(row[idx.apartment]):"",problem:idx.problem>=0?clean(row[idx.problem]):"",category,responsible:idx.responsible>=0?clean(row[idx.responsible]):"",status:idx.status>=0?clean(row[idx.status]):"",decisionDate:idx.decisionDate>=0?parseExcelDate(row[idx.decisionDate]):""});
    }
    if(!result.length) throw new Error("В файле не найдено ни одной записи с корректной датой.");
    return {records:result,invalid};
  }
  async function importFile(file) {
    const ext=file.name.split(".").pop().toLowerCase();
    if(!["xlsx","xls","csv"].includes(ext)) throw new Error("Поддерживаются только файлы CSV, XLS и XLSX.");
    const buf=await file.arrayBuffer();
    const parsed=parseWorkbook(buf,file.name);
    data=parsed.records; sourceName=file.name;
    fillMonths();
    $("sourceMeta").textContent=`Источник: ${file.name} · ${data.length} записей`;
    renderAll();
    const msg=`Загружено ${data.length} записей.${parsed.invalid.length?` Пропущено строк без корректной даты: ${parsed.invalid.length}.`:""}`;
    notify(msg);
  }
  function exportCsv() {
    const rows=[["Дата поступления","Апартамент","Проблема","Категория","Ответственный","Статус","Дата решения"],...data.map(r=>[r.date,r.apartment,r.problem,r.category,r.responsible,r.status,r.decisionDate])];
    const csv="\uFEFF"+rows.map(row=>row.map(v=>`"${String(v??"").replace(/"/g,'""')}"`).join(";")).join("\r\n");
    const blob=new Blob([csv],{type:"text/csv;charset=utf-8"}), url=URL.createObjectURL(blob), a=document.createElement("a");
    a.href=url;a.download="nikirent-data-export.csv";a.click();URL.revokeObjectURL(url);
  }
  $("monthSelect").addEventListener("change",renderStats);
  ["apartmentFilter","assigneeFilter","statusFilter"].forEach(id=>$(id).addEventListener("change",renderIssues));
  $("resetFilters").addEventListener("click",()=>{$("apartmentFilter").value="";$("assigneeFilter").value="";$("statusFilter").value="";renderIssues();});
  $("uploadBtn").addEventListener("click",()=>$("fileInput").click());
  $("fileInput").addEventListener("change",async e=>{const file=e.target.files[0];if(!file)return;try{await importFile(file);}catch(err){notify(err.message||"Не удалось прочитать файл.",true);}finally{e.target.value="";}});
  $("exportBtn").addEventListener("click",exportCsv);
  fillMonths(); renderAll();
})();