
const DB_NAME = "groupsave-local";
const DB_VERSION = 1;

let db;
let currentGroupId = null;
let selectedDate = today();
let editingGroupId = null;
let paymentMemberId = null;

const $ = id => document.getElementById(id);

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}

const uid = () => crypto.randomUUID
  ? crypto.randomUUID()
  : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

const money = (n, c = "UGX") =>
  `${c} ${Number(n || 0).toLocaleString("en-US")}`;

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));
}

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains("groups"))
        d.createObjectStore("groups", {keyPath:"id"});
      if (!d.objectStoreNames.contains("members"))
        d.createObjectStore("members", {keyPath:"id"});
      if (!d.objectStoreNames.contains("payments"))
        d.createObjectStore("payments", {keyPath:"id"});
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function store(name, mode = "readonly") {
  return db.transaction(name, mode).objectStore(name);
}

function all(name) {
  return new Promise((resolve, reject) => {
    const r = store(name).getAll();
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function put(name, obj) {
  return new Promise((resolve, reject) => {
    const r = store(name, "readwrite").put(obj);
    r.onsuccess = () => resolve(obj);
    r.onerror = () => reject(r.error);
  });
}

function del(name, id) {
  return new Promise((resolve, reject) => {
    const r = store(name, "readwrite").delete(id);
    r.onsuccess = () => resolve();
    r.onerror = () => reject(r.error);
  });
}

async function groupData(id = currentGroupId) {
  const [groups, members, payments] = await Promise.all([
    all("groups"), all("members"), all("payments")
  ]);
  return {
    g: groups.find(x => x.id === id),
    members: members.filter(x => x.groupId === id && !x.archived),
    payments: payments.filter(x => x.groupId === id)
  };
}

function dateLabel(date) {
  return new Date(date + "T12:00:00").toLocaleDateString(undefined, {
    weekday:"long", day:"numeric", month:"long", year:"numeric"
  });
}

function shiftDate(days) {
  const d = new Date(selectedDate + "T12:00:00");
  d.setDate(d.getDate() + days);
  selectedDate = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  renderGroup();
}

function addDatePicker() {
  let picker = $("selectedContributionDate");
  if (!picker) {
    picker = document.createElement("input");
    picker.type = "date";
    picker.id = "selectedContributionDate";
    picker.style.cssText = "width:100%;margin:0 0 12px;padding:13px;border:1px solid #dbe4dd;border-radius:12px;background:white;font:inherit;";
    $("periodLabel").parentElement.insertAdjacentElement("afterend", picker);
    picker.onchange = () => {
      if (picker.value) {
        selectedDate = picker.value;
        renderGroup();
      }
    };
  }
  picker.value = selectedDate;
}

async function renderHome() {
  const [groups, payments] = await Promise.all([
    all("groups"), all("payments")
  ]);

  $("grandTotal").textContent = money(
    payments.reduce((a,p) => a + Number(p.amount || 0), 0)
  );

  $("groupCount").textContent =
    `${groups.length} savings group${groups.length === 1 ? "" : "s"}`;

  $("groupsList").innerHTML = "";

  if (!groups.length) {
    $("groupsList").innerHTML =
      '<div class="empty">No groups yet. Create your first savings group.</div>';
    return;
  }

  for (const g of groups) {
    const total = payments
      .filter(p => p.groupId === g.id)
      .reduce((a,p) => a + Number(p.amount || 0), 0);

    const el = document.createElement("div");
    el.className = "group-card";
    el.innerHTML = `
      <div>
        <h3>${esc(g.name)}</h3>
        <p>${g.frequency} contributions</p>
      </div>
      <div class="group-money">${money(total,g.currency)} →</div>
    `;
    el.onclick = () => openGroup(g.id);
    $("groupsList").append(el);
  }
}

async function openGroup(id) {
  currentGroupId = id;
  selectedDate = today();
  $("homeView").hidden = true;
  $("groupView").hidden = false;
  await renderGroup();
}

async function renderGroup() {
  const {g, members, payments} = await groupData();
  if (!g) return;

  const dayPayments = payments.filter(p => p.date === selectedDate);
  const paidIds = new Set(dayPayments.map(p => p.memberId));

  const total = payments.reduce((a,p) => a + Number(p.amount || 0), 0);
  const paidCount = members.filter(m => paidIds.has(m.id)).length;

  $("groupTitle").textContent = g.name;
  $("groupFrequency").textContent = `${g.frequency.toUpperCase()} CONTRIBUTIONS`;
  $("groupMeta").textContent =
    `${members.length} active members · ${money(g.defaultAmount,g.currency)} expected per member`;

  $("groupTotal").textContent = money(total,g.currency);
  $("memberCount").textContent = members.length;
  $("paidCount").textContent = `${paidCount} / ${members.length}`;
  $("expectedTotal").textContent =
    money(members.length * Number(g.defaultAmount || 0),g.currency);

  $("periodLabel").textContent = dateLabel(selectedDate);
  $("periodLabel").parentElement.querySelector("strong").textContent =
    dateLabel(selectedDate);

  addDatePicker();

  const picker = $("selectedContributionDate");
  if (picker) picker.value = selectedDate;

  $("contributionList").innerHTML = "";

  if (!members.length) {
    $("contributionList").innerHTML =
      '<div class="empty">No active members. Add a member to begin.</div>';
  }

  for (const m of members) {
    const memberPayments = dayPayments.filter(p => p.memberId === m.id);
    const sum = memberPayments.reduce((a,p) => a + Number(p.amount || 0), 0);
    const paid = paidIds.has(m.id);

    const el = document.createElement("div");
    el.className = "member-card";
    el.style.flexWrap = "wrap";

    el.innerHTML = `
      <div class="member-info" style="flex:1;min-width:120px">
        <strong>${esc(m.name)}</strong>
        <span>${paid ? money(sum,g.currency) + " paid" : "Not yet paid"}</span>
      </div>
      <label style="display:flex;align-items:center;gap:7px;margin:0;font-size:12px">
        <input type="checkbox" class="paid-check" style="width:22px;height:22px;margin:0" ${paid ? "checked" : ""}>
        Paid
      </label>
      <button class="secondary small edit-member">Edit</button>
      <button class="danger-outline small remove-member">Remove</button>
    `;

    el.querySelector(".paid-check").onchange = async e => {
      if (e.target.checked) {
        const amount = Number(g.defaultAmount || 0);
        if (amount <= 0) {
          alert("Set the expected contribution amount in Edit group first.");
          e.target.checked = false;
          return;
        }

        await put("payments", {
          id:uid(),
          groupId:g.id,
          memberId:m.id,
          amount,
          date:selectedDate,
          periodKey:selectedDate,
          note:"",
          createdAt:new Date().toISOString()
        });
      } else {
        if (!confirm(`Remove ${m.name}'s payment record for ${dateLabel(selectedDate)}?`)) {
          e.target.checked = true;
          return;
        }

        for (const p of memberPayments) {
          await del("payments",p.id);
        }
      }

      await renderGroup();
      await renderHome();
    };

    el.querySelector(".edit-member").onclick = async () => {
      const name = prompt("Edit member name:",m.name);
      if (name === null) return;
      if (!name.trim()) {
        alert("Member name cannot be empty.");
        return;
      }
      await put("members",{...m,name:name.trim()});
      await renderGroup();
    };

    el.querySelector(".remove-member").onclick = async () => {
      if (!confirm(`Remove ${m.name} from the active member list? Their old payment history will be preserved.`)) return;
      await put("members",{...m,archived:true});
      await renderGroup();
    };

    $("contributionList").append(el);
  }

  $("memberTotals").innerHTML = "";
  $("memberTotals").hidden = true;
  $("memberTotals").previousElementSibling.hidden = true;
}

function showGroupDialog(g = null) {
  editingGroupId = g?.id || null;
  $("groupDialogTitle").textContent = g ? "Edit group" : "Create a group";
  $("groupName").value = g?.name || "";
  $("frequency").value = g?.frequency || "daily";
  $("defaultAmount").value = g?.defaultAmount ?? "";
  $("currency").value = g?.currency || "UGX";
  $("groupDialog").showModal();
}

$("newGroupBtn").onclick = () => showGroupDialog();

$("editGroupBtn").onclick = async () => {
  const {g} = await groupData();
  showGroupDialog(g);
};

$("groupForm").onsubmit = async e => {
  e.preventDefault();
  const name = $("groupName").value.trim();
  const amount = Number($("defaultAmount").value);
  if (!name || !Number.isFinite(amount) || amount < 0) return;

  let old;
  if (editingGroupId)
    old = (await all("groups")).find(g => g.id === editingGroupId);

  const g = {
    ...(old || {}),
    id:editingGroupId || uid(),
    name,
    frequency:$("frequency").value,
    defaultAmount:amount,
    currency:$("currency").value,
    createdAt:old?.createdAt || new Date().toISOString()
  };

  await put("groups",g);
  $("groupDialog").close();
  if (currentGroupId) await renderGroup();
  await renderHome();
};

$("addMemberBtn").onclick = () => $("memberDialog").showModal();

$("memberForm").onsubmit = async e => {
  e.preventDefault();
  const name = $("memberName").value.trim();
  if (!name) return;

  await put("members",{
    id:uid(),
    groupId:currentGroupId,
    name,
    createdAt:new Date().toISOString()
  });

  $("memberName").value = "";
  $("memberDialog").close();
  await renderGroup();
};

async function showPayment(m) {
  const {g} = await groupData();
  paymentMemberId = m.id;
  $("paymentTitle").textContent = `Payment from ${m.name}`;
  $("paymentPeriod").textContent = dateLabel(selectedDate);
  $("paymentAmount").value = g.defaultAmount;
  $("paymentDate").value = selectedDate;
  $("paymentNote").value = "";
  $("paymentDialog").showModal();
}

$("paymentForm").onsubmit = async e => {
  e.preventDefault();
  const {g} = await groupData();
  const amount = Number($("paymentAmount").value);
  const date = $("paymentDate").value;

  if (!Number.isFinite(amount) || amount <= 0 || !date) return;

  await put("payments",{
    id:uid(),
    groupId:g.id,
    memberId:paymentMemberId,
    amount,
    date,
    periodKey:date,
    note:$("paymentNote").value.trim(),
    createdAt:new Date().toISOString()
  });

  $("paymentDialog").close();
  selectedDate = date;
  await renderGroup();
  await renderHome();
};

async function showHistory(m) {
  const {g,payments} = await groupData();
  const list = payments
    .filter(p => p.memberId === m.id)
    .sort((a,b) => b.date.localeCompare(a.date));

  $("historyTitle").textContent = m.name + " – payment history";
  $("historyContent").innerHTML = list.length
    ? list.map(p => `
      <p>
        <strong>${esc(p.date)}</strong> · ${money(p.amount,g.currency)}
        ${p.note ? "<br><span class='muted'>" + esc(p.note) + "</span>" : ""}
        <button data-del="${esc(p.id)}" class="danger-outline small">Delete</button>
      </p>
    `).join("")
    : "No payments recorded yet.";

  for (const b of $("historyContent").querySelectorAll("[data-del]")) {
    b.onclick = async () => {
      if (!confirm("Delete this payment record?")) return;
      await del("payments",b.dataset.del);
      await showHistory(m);
      await renderGroup();
      await renderHome();
    };
  }

  $("historyDialog").showModal();
}

$("backBtn").onclick = () => {
  $("groupView").hidden = true;
  $("homeView").hidden = false;
  currentGroupId = null;
  renderHome();
};

$("prevPeriod").onclick = () => shiftDate(-1);
$("nextPeriod").onclick = () => shiftDate(1);

$("deleteGroupBtn").onclick = async () => {
  if (!confirm("Delete this group and all its members and payments? Export a backup first if needed.")) return;

  const [members,payments] = await Promise.all([
    all("members"),all("payments")
  ]);

  for (const m of members.filter(x => x.groupId === currentGroupId))
    await del("members",m.id);

  for (const p of payments.filter(x => x.groupId === currentGroupId))
    await del("payments",p.id);

  await del("groups",currentGroupId);
  currentGroupId = null;
  $("groupView").hidden = true;
  $("homeView").hidden = false;
  await renderHome();
};

async function exportData(groupOnly = false) {
  const [groups,members,payments] = await Promise.all([
    all("groups"),all("members"),all("payments")
  ]);

  const id = currentGroupId;
  const data = {
    app:"GroupSave",
    version:1,
    exportedAt:new Date().toISOString(),
    groups:groupOnly ? groups.filter(g => g.id === id) : groups,
    members:groupOnly ? members.filter(m => m.groupId === id) : members,
    payments:groupOnly ? payments.filter(p => p.groupId === id) : payments
  };

  const blob = new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `groupsave-backup-${today()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

$("backupBtn").onclick = () => exportData(false);
$("groupExportBtn").onclick = () => exportData(true);
$("restoreBtn").onclick = () => $("restoreFile").click();

$("restoreFile").onchange = async e => {
  const f = e.target.files[0];
  if (!f) return;

  try {
    const d = JSON.parse(await f.text());
    if (d.app !== "GroupSave" ||
        !Array.isArray(d.groups) ||
        !Array.isArray(d.members) ||
        !Array.isArray(d.payments))
      throw Error("Invalid backup");

    if (!confirm("Import backup? Existing records with matching IDs will be replaced.")) return;

    for (const x of d.groups) await put("groups",x);
    for (const x of d.members) await put("members",x);
    for (const x of d.payments) await put("payments",x);

    await renderHome();
    alert("Backup restored.");
  } catch(err) {
    alert("Could not restore: " + err.message);
  }

  e.target.value = "";
};

document.querySelectorAll("[data-close]").forEach(b => {
  b.onclick = () => b.closest("dialog").close();
});

(async () => {
  try {
    db = await openDB();
    await renderHome();
    if ("serviceWorker" in navigator)
      navigator.serviceWorker.register("./sw.js").catch(() => {});
  } catch(e) {
    alert("Local storage could not be opened. Please use a recent browser.");
  }
})();
