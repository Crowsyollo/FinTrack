const DATA_FILE = "fintrack_data.json";
const CATEGORIES = {
  income: ["Gaji", "Bonus", "Hadiah", "Usaha", "Investasi", "Lainnya"],
  expense: ["Makanan/Minuman", "Transportasi", "Belanja", "Tagihan", "Hiburan", "Kesehatan", "Pendidikan", "Lainnya"]
};
const $ = (id) => document.getElementById(id);
const today = new Date();
const monthNow = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,"0")}`;
const dateNow = `${monthNow}-${String(today.getDate()).padStart(2,"0")}`;
let transactions = [];
let monthlyBudget = 0;
let selectedMonth = monthNow;
let chart = null;
let toastTimer;
let catChart=null;
const CAT_META={"Makanan/Minuman":["\u{1F35C}","#f59e0b"],"Transportasi":["\u{1F697}","#3b82f6"],"Belanja":["\u{1F6CD}\uFE0F","#ec4899"],"Tagihan":["\u{1F9FE}","#8b5cf6"],"Hiburan":["\u{1F3AC}","#14b8a6"],"Kesehatan":["\u{1F48A}","#ef4444"],"Pendidikan":["\u{1F4DA}","#6366f1"],"Gaji":["\u{1F4BC}","#17764e"],"Bonus":["\u{1F381}","#22a06b"],"Hadiah":["\u{1F389}","#f97316"],"Usaha":["\u{1F3EA}","#0ea5a5"],"Investasi":["\u{1F4C8}","#16a34a"],"Lainnya":["\u2728","#78857d"]};
const catMeta=c=>CAT_META[c]||["\u2022","#78857d"];

/* ──── JSON Storage Layer ──── */
function getStorageData(){
  try {
    const raw = localStorage.getItem(DATA_FILE);
    if(raw) return JSON.parse(raw);
  } catch {}
  return null;
}
function loadFromStorage(){
  const data = getStorageData();
  if(data){
    transactions = Array.isArray(data.transactions) ? data.transactions : [];
    monthlyBudget = (data.budget==null?3000000:Number(data.budget)||0);
    customLinks = cleanLinks(data.links);
    if(data.theme === "dark") document.body.classList.add("dark");
  }
}
function saveData(){
  const data = {
    version: 1,
    lastModified: new Date().toISOString(),
    budget: monthlyBudget,
    theme: document.body.classList.contains("dark") ? "dark" : "light",
    links: customLinks,
    transactions: transactions
  };
  localStorage.setItem(DATA_FILE, JSON.stringify(data, null, 2));
}
function exportJson(){
  const data = {
    version: 1,
    exportedAt: new Date().toISOString(),
    budget: monthlyBudget,
    theme: document.body.classList.contains("dark") ? "dark" : "light",
    links: customLinks,
    transactions: transactions
  };
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], {type: "application/json;charset=utf-8;"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `fintrack-data-${dateNow}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("Data berhasil diekspor ke file JSON.");
}
function importJson(file){
  if(!file) return;
  const reader = new FileReader();
  reader.onload = function(e){
    try {
      const data = JSON.parse(e.target.result);
      if(!data || !Array.isArray(data.transactions)){
        showToast("Format file JSON tidak valid."); return;
      }
      const count = data.transactions.length;
      if(!confirm(`File berisi ${count} transaksi. Data saat ini akan diganti. Lanjutkan?`)) return;
      transactions = data.transactions;
      monthlyBudget = (data.budget==null?3000000:Number(data.budget)||0);
    customLinks = cleanLinks(data.links);
      if(data.theme === "dark") document.body.classList.add("dark");
      else document.body.classList.remove("dark");
      saveData(); updateCategoryFilter(); refresh();
      showToast(`Berhasil mengimpor ${count} transaksi dari JSON.`);
    } catch(err) {
      showToast("Gagal membaca file JSON: " + err.message);
    }
  };
  reader.readAsText(file);
}
function money(value){
  return new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0}).format(value || 0);
}
function formatDate(date){
  if(!date) return "-";
  return new Date(date+"T00:00:00").toLocaleDateString("id-ID",{day:"2-digit",month:"short",year:"numeric"});
}
function monthTransactions(month=selectedMonth){
  return transactions.filter(t => t.date.startsWith(month));
}
function totals(items){
  return items.reduce((a,t)=>{ if(t.type==="income") a.income+=t.amount; else a.expense+=t.amount; return a; },{income:0,expense:0});
}
function balance(){
  const all = totals(transactions);
  return all.income-all.expense;
}
function showToast(message){
  const el=$("toast"); el.textContent=message; el.classList.add("show");
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove("show"),2600);
}
function safeText(value){
  return String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function transactionRow(t,withActions=false){
  const income=t.type==="income",m=catMeta(t.category);
  return `<tr>
    <td><div class="transaction-title"><span class="transaction-symbol" style="background:${m[1]}22;color:${m[1]}">${m[0]}</span><span>${safeText(t.name)}${t.note?`<small style="display:block;color:var(--muted);font-weight:400;margin-top:3px">${safeText(t.note)}</small>`:""}</span></div></td>
    <td><span class="category-tag" style="background:${m[1]}1f;color:${m[1]}">${safeText(t.category)}</span></td>
    <td>${formatDate(t.date)}</td>
    <td><span class="type-tag ${t.type}">${income?"\u2197 Pemasukan":"\u2198 Pengeluaran"}</span></td>
    <td class="align-right ${income?"amount-income":"amount-expense"}">${income?"+":"\u2212"} ${money(t.amount)}</td>
    ${withActions?`<td><div class="row-actions"><button data-edit="${t.id}" aria-label="Edit transaksi">Edit</button><button data-delete="${t.id}" aria-label="Hapus transaksi">Hapus</button></div></td>`:""}
  </tr>`;
}
function setMoney(id,to){const el=$(id),from=Number(el.dataset.v||0);el.dataset.v=to;cancelAnimationFrame(el._r);
  if(from===to||matchMedia("(prefers-reduced-motion: reduce)").matches){el.textContent=money(to);return;}
  const t0=performance.now();(function step(n){const p=Math.min(1,(n-t0)/600);el.textContent=money(Math.round(from+(to-from)*(1-Math.pow(1-p,3))));if(p<1)el._r=requestAnimationFrame(step)})(t0);}
function prevMonthKey(m){const d=new Date(+m.slice(0,4),+m.slice(5,7)-2,1);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")}
function setTrend(id,cur,prev,upIsGood){const el=$(id);if(!prev)return;const p=Math.round((cur-prev)/prev*100),good=upIsGood?p>=0:p<=0;
  el.textContent=`${p>=0?"\u25B2":"\u25BC"} ${Math.abs(p)}% dari bulan lalu`;el.className="summary-foot "+(good?"positive":"negative");}
function renderCategory(items){
  const g={};items.filter(x=>x.type==="expense").forEach(x=>g[x.category]=(g[x.category]||0)+x.amount);
  const e=Object.entries(g).sort((a,b)=>b[1]-a[1]),tot=e.reduce((s,x)=>s+x[1],0);
  $("donutEmpty").classList.toggle("hidden",e.length>0);document.querySelector(".donut-area").classList.toggle("hidden",!e.length);
  $("donutLegend").innerHTML=e.map(([n,v])=>`<li><i style="background:${catMeta(n)[1]}"></i><span>${safeText(n)}</span><b>${Math.round(v/tot*100)}%</b></li>`).join("");
  if(catChart)catChart.destroy();if(!e.length||typeof Chart==="undefined")return;
  catChart=new Chart($("categoryChart"),{type:"doughnut",data:{labels:e.map(x=>x[0]),datasets:[{data:e.map(x=>x[1]),backgroundColor:e.map(x=>catMeta(x[0])[1]),borderWidth:0,hoverOffset:6}]},options:{responsive:true,maintainAspectRatio:false,cutout:"68%",plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>`${c.label}: ${money(c.raw)}`}}}}});
}
function renderInsights(items,t,pt){
  const L=[],g={};items.filter(x=>x.type==="expense").forEach(x=>g[x.category]=(g[x.category]||0)+x.amount);
  const top=Object.entries(g).sort((a,b)=>b[1]-a[1])[0];
  if(top)L.push(["\u{1F525}",`Pengeluaran terbesar: <b>${safeText(top[0])}</b> (${money(top[1])}).`]);
  if(pt.expense&&t.expense){const d=t.expense-pt.expense;L.push([d<=0?"\u{1F389}":"\u26A0\uFE0F",d<=0?`Kamu hemat <b>${money(-d)}</b> dibanding bulan lalu.`:`Pengeluaran naik <b>${money(d)}</b> dari bulan lalu.`]);}
  if(t.income){const r=Math.round((t.income-t.expense)/t.income*100);L.push(["\u{1F4B0}",r>=0?`Kamu menyisihkan <b>${r}%</b> dari pemasukan bulan ini.`:"Pengeluaran melebihi pemasukan bulan ini."]);}
  $("insightList").innerHTML=L.length?L.map(([i,s])=>`<li><span>${i}</span><p>${s}</p></li>`).join(""):'<li class="empty-state">Tambahkan transaksi untuk melihat insight.</li>';
}
function loadSample(){const m=selectedMonth,d=n=>`${m}-${String(n).padStart(2,"0")}`;
  [["Gaji bulanan","income","Gaji",8000000,1],["Makan siang","expense","Makanan/Minuman",45000,3],["Bensin","expense","Transportasi",150000,4],["Listrik & internet","expense","Tagihan",650000,5],["Nonton bioskop","expense","Hiburan",120000,8],["Belanja bulanan","expense","Belanja",900000,10],["Freelance desain","income","Usaha",1500000,12],["Obat flu","expense","Kesehatan",85000,14],["Kopi & snack","expense","Makanan/Minuman",60000,16]]
  .forEach(([name,type,category,amount,day],i)=>transactions.push({id:String(Date.now()+i),name,type,category,amount,date:d(day),note:"",createdAt:Date.now()+i}));
  if(!monthlyBudget)monthlyBudget=3000000;saveData();updateCategoryFilter();refresh();showToast("Data contoh ditambahkan.");}
function updateDashboard(){
  const items=monthTransactions(); const t=totals(items);
  setMoney("totalBalance",balance());
  setMoney("totalIncome",t.income);
  setMoney("totalExpense",t.expense);
  setMoney("remainingBudget",monthlyBudget-t.expense);$("remainingBudget").classList.toggle("neg",monthlyBudget-t.expense<0);
  const pt=totals(monthTransactions(prevMonthKey(selectedMonth)));setTrend("incomeTrend",t.income,pt.income,true);setTrend("expenseTrend",t.expense,pt.expense,false);
  $("budgetSpent").textContent=money(t.expense); $("budgetLimit").textContent=money(monthlyBudget);
  const percent=monthlyBudget>0?Math.min(100,Math.round(t.expense/monthlyBudget*100)):0;
  $("budgetPercent").textContent=percent+"%";
  $("budgetCircle").style.background=`conic-gradient(${t.expense>monthlyBudget?"#d66a65":"var(--green)"} ${percent*3.6}deg,var(--track) 0deg)`;
  $("budgetHint").textContent=monthlyBudget===0?"Atur anggaran bulanan untuk mulai memantau pengeluaran.":t.expense>monthlyBudget?"Pengeluaran sudah melewati batas anggaran.":`Kamu telah menggunakan ${percent}% dari anggaran bulan ini.`;
  const recent=[...transactions].sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt-a.createdAt).slice(0,5);
  $("recentTable").innerHTML=recent.map(x=>transactionRow(x)).join("");
  $("recentEmpty").classList.toggle("hidden",recent.length>0);
  renderChart(items);renderCategory(items);renderInsights(items,t,pt);
}
function renderChart(items){
  if(typeof Chart==="undefined") return;
  const byDay={};
  items.forEach(t=>{const day=Number(t.date.slice(-2)); if(!byDay[day])byDay[day]={income:0,expense:0};byDay[day][t.type]+=t.amount;});
  const labels=Array.from({length:new Date(Number(selectedMonth.slice(0,4)),Number(selectedMonth.slice(5,7)),0).getDate()},(_,i)=>String(i+1));
  const income=labels.map((_,i)=>byDay[i+1]?.income||0),expense=labels.map((_,i)=>byDay[i+1]?.expense||0);
  const ctx=$("cashflowChart"); if(chart)chart.destroy();
  chart=new Chart(ctx,{type:"bar",data:{labels,datasets:[
    {label:"Pemasukan",data:income,backgroundColor:"#32966c",borderRadius:4,maxBarThickness:12},
    {label:"Pengeluaran",data:expense,backgroundColor:"#e0645c",borderRadius:4,maxBarThickness:12}
  ]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>`${c.dataset.label}: ${money(c.raw)}`}}},scales:{x:{grid:{display:false},ticks:{color:"#8a948d",maxTicksLimit:10}},y:{beginAtZero:true,grid:{color:"rgba(130,145,135,.12)"},ticks:{color:"#8a948d",callback:v=>v>=1000000?(v/1000000)+" jt":v>=1000?(v/1000)+" rb":v}}}}});
}
function updateTransactions(){
  const query=$("searchInput").value.trim().toLowerCase(),type=$("typeFilter").value,cat=$("categoryFilter").value,month=$("transactionMonth").value;
  const filtered=[...transactions].filter(t=>(!query||t.name.toLowerCase().includes(query)||(t.note||"").toLowerCase().includes(query))&&(type==="all"||t.type===type)&&(cat==="all"||t.category===cat)&&(!month||t.date.startsWith(month))).sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt-a.createdAt);
  $("transactionsTable").innerHTML=filtered.map(t=>transactionRow(t,true)).join("");
  $("transactionsEmpty").classList.toggle("hidden",filtered.length>0);
  $("transactionCount").textContent=`${filtered.length} transaksi`;
}
function updateBudgetPage(){
  const items=monthTransactions(),t=totals(items),remaining=monthlyBudget-t.expense,percent=monthlyBudget?Math.round(t.expense/monthlyBudget*100):0;
  $("budgetPageLimit").textContent=money(monthlyBudget);$("budgetPageSpent").textContent=money(t.expense);$("budgetPageRemaining").textContent=money(remaining);
  $("budgetPagePercent").textContent=percent+"%";$("wideProgressBar").style.width=Math.min(100,percent)+"%";
  $("wideProgressBar").style.background=percent>100?"#d66a65":"var(--green)";
  $("budgetPeriodText").textContent=`Periode ${new Date(selectedMonth+"-01T00:00:00").toLocaleDateString("id-ID",{month:"long",year:"numeric"})}`;
  $("budgetStatus").textContent=monthlyBudget===0?"Belum ada anggaran yang ditetapkan.":percent>100?`Pengeluaran melebihi anggaran sebesar ${money(t.expense-monthlyBudget)}.`:`Sisa anggaran saat ini ${money(remaining)}.`;
  const groups={};items.filter(x=>x.type==="expense").forEach(x=>groups[x.category]=(groups[x.category]||0)+x.amount);
  const entries=Object.entries(groups).sort((a,b)=>b[1]-a[1]);
  $("categoryBreakdown").innerHTML=entries.length?entries.map(([name,value])=>`<div><div class="category-line-head"><span>${safeText(name)}</span><span>${money(value)}</span></div><div class="category-track"><span style="width:${t.expense?value/t.expense*100:0}%"></span></div></div>`).join(""):`<div class="empty-state">Belum ada pengeluaran pada periode ini.</div>`;
}
function updateReport(){
  const month=$("reportMonth").value||monthNow;const items=monthTransactions(month).sort((a,b)=>b.date.localeCompare(a.date));
  const t=totals(items);$("reportIncome").textContent=money(t.income);$("reportExpense").textContent=money(t.expense);$("reportNet").textContent=money(t.income-t.expense);
  $("reportTable").innerHTML=items.map(x=>transactionRow(x)).join("");$("reportEmpty").classList.toggle("hidden",items.length>0);
  renderReportCategories(items,t);
}
/* Tabel ringkasan per kategori (halaman Laporan) */
function renderReportCategories(items,t){
  const groups={};
  items.forEach(x=>{const k=x.type+"|"+x.category;(groups[k]=groups[k]||{type:x.type,category:x.category,count:0,total:0});groups[k].count++;groups[k].total+=x.amount;});
  const rows=Object.values(groups).sort((a,b)=>(a.type===b.type?b.total-a.total:(a.type==="income"?-1:1)));
  $("reportCategoryTable").innerHTML=rows.map(g=>{
    const income=g.type==="income",m=catMeta(g.category),base=income?t.income:t.expense,pct=base?Math.round(g.total/base*100):0;
    return `<tr>
      <td><span class="category-tag" style="background:${m[1]}1f;color:${m[1]}">${m[0]} ${safeText(g.category)}</span></td>
      <td><span class="type-tag ${g.type}">${income?"\u2197 Pemasukan":"\u2198 Pengeluaran"}</span></td>
      <td class="align-right">${g.count}</td>
      <td class="align-right ${income?"amount-income":"amount-expense"}">${money(g.total)}</td>
      <td><div class="mini-bar" role="img" aria-label="${pct}% dari total ${income?"pemasukan":"pengeluaran"}"><span style="width:${pct}%;background:${m[1]}"></span></div><small class="mini-pct">${pct}%</small></td>
    </tr>`;}).join("");
  $("reportCategoryEmpty").classList.toggle("hidden",rows.length>0);
}
/* Tabel daftar kategori (halaman Panduan) */
function renderGuideCategories(){
  const row=(label,list,type)=>`<tr><td><span class="type-tag ${type}">${label}</span></td><td><div class="tag-list">${list.map(c=>{const m=catMeta(c);return `<span class="category-tag" style="background:${m[1]}1f;color:${m[1]}">${m[0]} ${safeText(c)}</span>`;}).join("")}</div></td></tr>`;
  $("guideCategoryTable").innerHTML=row("\u2197 Pemasukan",CATEGORIES.income,"income")+row("\u2198 Pengeluaran",CATEGORIES.expense,"expense");
}
function refresh(){
  updateDashboard();updateTransactions();updateBudgetPage();updateReport();renderLinks();
}
function setCategoryOptions(type,selected){
  const options=CATEGORIES[type].map(c=>`<option value="${c}">${c}</option>`).join("");
  $("transactionCategory").innerHTML=options;if(selected&&CATEGORIES[type].includes(selected))$("transactionCategory").value=selected;
}
function updateCategoryFilter(){
  const current=$("categoryFilter").value;
  const all=[...new Set(transactions.map(t=>t.category))].sort();
  $("categoryFilter").innerHTML='<option value="all">Semua kategori</option>'+all.map(c=>`<option value="${safeText(c)}">${safeText(c)}</option>`).join("");
  $("categoryFilter").value=all.includes(current)?current:"all";
}
function openTransactionModal(item=null){
  $("transactionForm").reset();$("transactionId").value=item?.id||"";
  $("modalTitle").textContent=item?"Edit transaksi":"Tambah transaksi";
  $("transactionName").value=item?.name||"";$("transactionType").value=item?.type||"expense";
  setCategoryOptions($("transactionType").value,item?.category);
  $("transactionAmount").value=item?.amount||"";$("transactionDate").value=item?.date||dateNow;$("transactionNote").value=item?.note||"";
  $("transactionModal").classList.remove("hidden");$("transactionName").focus();
}
function closeTransactionModal(){$("transactionModal").classList.add("hidden")}
function openBudgetModal(){$("budgetInput").value=monthlyBudget||"";$("budgetModal").classList.remove("hidden")}
function closeBudgetModal(){$("budgetModal").classList.add("hidden")}
function navigate(page){
  const valid=["dashboard","transactions","budget","reports","guide","links"].includes(page)?page:"dashboard";
  document.querySelectorAll(".page-section").forEach(s=>s.classList.remove("active"));
  $(valid+"Page").classList.add("active");
  document.querySelectorAll(".nav-link[data-page]").forEach(a=>a.classList.toggle("active",a.dataset.page===valid));
  $("pageTitle").textContent={dashboard:"Dashboard",transactions:"Transaksi",budget:"Anggaran",reports:"Laporan",guide:"Panduan",links:"Tautan"}[valid];
  $("sidebar").classList.remove("open");history.replaceState(null,"","#"+valid);
  if(valid==="reports")updateReport();
}
function exportCsv(){
  const month=$("reportMonth").value||monthNow;const items=monthTransactions(month);
  if(!items.length){showToast("Tidak ada transaksi untuk diekspor.");return;}
  const rows=[["Nama transaksi","Jenis","Kategori","Tanggal","Jumlah","Catatan"],...items.map(t=>[t.name,t.type==="income"?"Pemasukan":"Pengeluaran",t.category,t.date,t.amount,t.note])];
  const csv="\uFEFF"+rows.map(row=>row.map(v=>`"${String(v??"").replace(/"/g,'""')}"`).join(",")).join("\n");
  const blob=new Blob([csv],{type:"text/csv;charset=utf-8;"});const url=URL.createObjectURL(blob);
  const a=document.createElement("a");a.href=url;a.download=`fintrack-laporan-${month}.csv`;a.click();URL.revokeObjectURL(url);showToast("Laporan CSV berhasil diunduh.");
}
function bindEvents(){
  document.querySelectorAll("[data-page]").forEach(a=>a.addEventListener("click",e=>{e.preventDefault();navigate(a.dataset.page)}));
  document.querySelectorAll("[data-go]").forEach(a=>a.addEventListener("click",e=>{e.preventDefault();navigate(a.dataset.go)}));
  $("quickAdd").onclick=()=>openTransactionModal();$("addFromTransactions").onclick=()=>openTransactionModal();
  $("closeModal").onclick=closeTransactionModal;$("cancelModal").onclick=closeTransactionModal;
  $("transactionModal").addEventListener("click",e=>{if(e.target===$("transactionModal"))closeTransactionModal()});
  $("transactionType").addEventListener("change",e=>setCategoryOptions(e.target.value));
  $("transactionForm").addEventListener("submit",e=>{
    e.preventDefault();const id=$("transactionId").value;
    const amount=Number($("transactionAmount").value);
    if(!Number.isFinite(amount)||amount<=0){showToast("Masukkan jumlah yang valid.");return;}
    const item={id:id||String(Date.now()),name:$("transactionName").value.trim(),type:$("transactionType").value,category:$("transactionCategory").value,amount,date:$("transactionDate").value,note:$("transactionNote").value.trim(),createdAt:id?(transactions.find(t=>t.id===id)?.createdAt||Date.now()):Date.now()};
    if(!item.name||!item.date){showToast("Lengkapi data transaksi.");return;}
    if(id){transactions=transactions.map(t=>t.id===id?item:t);showToast("Transaksi berhasil diperbarui.");}
    else{transactions.push(item);showToast("Transaksi berhasil ditambahkan.");}
    saveData();updateCategoryFilter();refresh();closeTransactionModal();
  });
  $("transactionsTable").addEventListener("click",e=>{
    const edit=e.target.closest("[data-edit]"),del=e.target.closest("[data-delete]");
    if(edit){const item=transactions.find(t=>t.id===edit.dataset.edit);if(item)openTransactionModal(item);}
    if(del){const item=transactions.find(t=>t.id===del.dataset.delete);if(item&&confirm(`Hapus transaksi "${item.name}"?`)){transactions=transactions.filter(t=>t.id!==item.id);saveData();updateCategoryFilter();refresh();showToast("Transaksi berhasil dihapus.");}}
  });
  ["searchInput","typeFilter","categoryFilter","transactionMonth"].forEach(id=>$(id).addEventListener(id==="searchInput"?"input":"change",updateTransactions));
  $("clearFilters").onclick=()=>{$("searchInput").value="";$("typeFilter").value="all";$("categoryFilter").value="all";$("transactionMonth").value="";updateTransactions()};
  $("dashboardMonth").value=monthNow;$("transactionMonth").value=monthNow;$("reportMonth").value=monthNow;
  $("dashboardMonth").addEventListener("change",e=>{selectedMonth=e.target.value||monthNow;$("reportMonth").value=selectedMonth;refresh()});
  $("reportMonth").addEventListener("change",updateReport);
  $("editBudget").onclick=openBudgetModal;$("closeBudgetModal").onclick=closeBudgetModal;$("cancelBudget").onclick=closeBudgetModal;
  $("budgetModal").addEventListener("click",e=>{if(e.target===$("budgetModal"))closeBudgetModal()});
  $("budgetForm").addEventListener("submit",e=>{e.preventDefault();monthlyBudget=Number($("budgetInput").value);if(monthlyBudget<0||!Number.isFinite(monthlyBudget)){showToast("Masukkan anggaran yang valid.");return;}saveData();refresh();closeBudgetModal();showToast("Anggaran berhasil disimpan.")});
  $("exportCsv").onclick=exportCsv;$("loadSample").onclick=loadSample;
  $("exportJson").onclick=exportJson;
  $("importJson").onclick=()=>$("jsonFileInput").click();
  $("jsonFileInput").addEventListener("change",e=>{importJson(e.target.files[0]);e.target.value="";});
  $("themeToggle").onclick=()=>{document.body.classList.toggle("dark");saveData();if(chart)renderChart(monthTransactions())};
  $("menuToggle").onclick=()=>$("sidebar").classList.toggle("open");
}
/* ──── Tautan aplikasi lain ──── */
const APP_LINKS=[
  {name:"YouTube",url:"https://www.youtube.com",color:"#e62117",mark:"\u25B6"},
  {name:"Instagram",url:"https://www.instagram.com",color:"#c13584",mark:"IG"},
  {name:"WhatsApp",url:"https://web.whatsapp.com",color:"#1fa855",mark:"WA"},
  {name:"TikTok",url:"https://www.tiktok.com",color:"#1b1b1b",mark:"TT"},
  {name:"Facebook",url:"https://www.facebook.com",color:"#1877f2",mark:"f"},
  {name:"Google",url:"https://www.google.com",color:"#4285f4",mark:"G"},
  {name:"Gmail",url:"https://mail.google.com",color:"#d93025",mark:"M"},
  {name:"GitHub",url:"https://github.com",color:"#24292f",mark:"GH"}
];
let customLinks=[];
/* Hanya http/https yang diterima, mencegah javascript: dan skema berbahaya lain */
function normalizeUrl(value){
  let v=String(value||"").trim();if(!v)return null;
  if(!/^[a-z][a-z0-9+.-]*:/i.test(v))v="https://"+v;
  try{const u=new URL(v);return (u.protocol==="https:"||u.protocol==="http:")&&u.hostname.includes(".")?u.href:null;}catch{return null;}
}
function cleanLinks(list){
  if(!Array.isArray(list))return[];
  return list.map((l,i)=>({id:String((l&&l.id)||Date.now()+i),name:String((l&&l.name)||"").trim().slice(0,40),url:normalizeUrl(l&&l.url)})).filter(l=>l.name&&l.url);
}
function linkHost(url){try{return new URL(url).hostname.replace(/^www\./,"");}catch{return url;}}
function linkCard(l,custom){
  const color=l.color||"#17764e",mark=l.mark||l.name.trim().charAt(0).toUpperCase()||"?";
  return `<div class="link-item${custom?" custom":""}"><a class="link-card" href="${safeText(l.url)}" target="_blank" rel="noopener noreferrer" aria-label="Buka ${safeText(l.name)} di tab baru"><span class="link-badge" style="background:${color}" aria-hidden="true">${safeText(mark)}</span><span class="link-info"><strong>${safeText(l.name)}</strong><small>${safeText(linkHost(l.url))}</small></span><span class="link-arrow" aria-hidden="true">\u2197</span></a>${custom?`<button class="link-remove" type="button" data-delete-link="${safeText(l.id)}" aria-label="Hapus tautan ${safeText(l.name)}">&times;</button>`:""}</div>`;
}
function renderLinks(){
  $("popularLinks").innerHTML=APP_LINKS.map(l=>linkCard(l,false)).join("");
  $("customLinks").innerHTML=customLinks.map(l=>linkCard(l,true)).join("");
  $("customLinksEmpty").classList.toggle("hidden",customLinks.length>0);
}
function openLinkModal(){$("linkForm").reset();$("linkModal").classList.remove("hidden");$("linkName").focus();}
function closeLinkModal(){$("linkModal").classList.add("hidden");}
function bindLinkEvents(){
  $("addLink").onclick=openLinkModal;$("closeLinkModal").onclick=closeLinkModal;$("cancelLink").onclick=closeLinkModal;
  $("linkModal").addEventListener("click",e=>{if(e.target===$("linkModal"))closeLinkModal()});
  $("linkForm").addEventListener("submit",e=>{
    e.preventDefault();
    const name=$("linkName").value.trim(),url=normalizeUrl($("linkUrl").value);
    if(!name){showToast("Isi nama aplikasi terlebih dahulu.");return;}
    if(!url){showToast("Alamat tidak valid. Gunakan alamat web, misalnya instagram.com/akunmu.");return;}
    if(customLinks.length>=24){showToast("Batas 24 tautan tercapai. Hapus salah satu dulu.");return;}
    customLinks.push({id:String(Date.now()),name:name.slice(0,40),url});
    saveData();renderLinks();closeLinkModal();showToast("Tautan berhasil disimpan.");
  });
  $("customLinks").addEventListener("click",e=>{
    const btn=e.target.closest("[data-delete-link]");if(!btn)return;
    const l=customLinks.find(x=>x.id===btn.dataset.deleteLink);if(!l)return;
    if(!confirm(`Hapus tautan "${l.name}"?`))return;
    customLinks=customLinks.filter(x=>x.id!==l.id);saveData();renderLinks();showToast("Tautan dihapus.");
  });
}

function init(){
  loadFromStorage();
  $("currentDate").textContent=today.toLocaleDateString("id-ID",{weekday:"short",day:"numeric",month:"short",year:"numeric"});
  $("year").textContent=today.getFullYear();$("todayLabel").textContent=today.toLocaleDateString("id-ID",{weekday:"long",day:"numeric",month:"long",year:"numeric"}).toUpperCase();
  bindEvents();bindLinkEvents();updateCategoryFilter();renderGuideCategories();refresh();
  const page=location.hash.replace("#","");if(page)navigate(page);
}
init();