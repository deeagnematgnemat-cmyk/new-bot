import baileys from "@whiskeysockets/baileys";
const makeWASocket = baileys.default || baileys.makeWASocket || baileys;
const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, downloadMediaMessage, Browsers } = baileys;
import pino from "pino";
import fs from "fs";
import crypto from "crypto";
import sharp from "sharp";
import { Sticker, StickerTypes } from "wa-sticker-formatter";

// إصلاح Node 18: المكتبة تحتاج crypto كمتغير عام
globalThis.crypto ??= crypto.webcrypto;

// ═════════════ الإعدادات ═════════════
const CONFIG = {
  botName: "『✦』 𝐸𝓇𝑒𝓃 🍷 𝐵𝑜𝓉 『✦』",
  defaultPrefix: ".",
  botNumber: "962796163926",
  owner: ["962796163926"], // أضف أرقام مالكين آخرين هنا
  footer: "✦ Eren Bot • صُنع بحب 🍷",
  pack: "Eren Bot",
  author: "🍷",
  giphyKey: "", // مفتاح Giphy المجاني (developers.giphy.com) لأمر .حزمة
};

// ═════════════ قاعدة البيانات (ملف JSON) ═════════════
const DB_FILE = "db.json";
const db = fs.existsSync(DB_FILE)
  ? JSON.parse(fs.readFileSync(DB_FILE, "utf8"))
  : { users: {}, groups: {}, settings: { public: true, prefix: CONFIG.defaultPrefix } };
db.sounds ??= {};
const save = () => fs.writeFileSync(DB_FILE, JSON.stringify(db));
setInterval(save, 30000);
const udb = (j) => (db.users[j] ??= { xp: 0, money: 100, lastDaily: 0, lastWork: 0, msgs: 0, banned: false });
const gdb = (j) => (db.groups[j] ??= { antilink: false, welcome: false, warns: {} });

// ═════════════ أدوات مساعدة ═════════════
const num = (j = "") => j.split("@")[0].split(":")[0];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const jget = async (url) => (await fetch(url, { signal: AbortSignal.timeout(10000) })).json();
const unwrap = (m) => m?.ephemeralMessage?.message || m?.viewOnceMessage?.message || m?.viewOnceMessageV2?.message || m;
const levelOf = (xp) => Math.floor(Math.sqrt(xp / 20));
const startedAt = Date.now();
const games = new Map();

async function getMedia(msg, kinds = ["imageMessage", "videoMessage", "stickerMessage"]) {
  const own = msg.message;
  const ci = (own.extendedTextMessage || own.imageMessage || own.videoMessage || own.stickerMessage || own.audioMessage)?.contextInfo;
  const q = ci?.quotedMessage ? unwrap(ci.quotedMessage) : null;
  const sources = [[own, msg.key]];
  if (q) sources.push([q, { remoteJid: msg.key.remoteJid, id: ci.stanzaId, participant: ci.participant }]);
  for (const [m, key] of sources) {
    const type = kinds.find((t) => m[t]);
    if (type) return { type, mime: m[type].mimetype, buffer: await downloadMediaMessage({ key, message: m }, "buffer", {}) };
  }
  return null;
}

function getTargets(msg, args) {
  const ci = msg.message?.extendedTextMessage?.contextInfo;
  if (ci?.mentionedJid?.length) return ci.mentionedJid;
  if (ci?.participant) return [ci.participant];
  const n = args.find((a) => /^\+?\d{7,15}$/.test(a));
  return n ? [n.replace("+", "") + "@s.whatsapp.net"] : [];
}

// ═════════════ سجل الأوامر ═════════════
const SEC = {
  main: "🏠 الرئيسية",
  group: "👥 المجموعات",
  protect: "🛡️ الحماية",
  economy: "💰 الاقتصاد",
  games: "🎮 الألعاب",
  fun: "😂 الترفيه",
  tools: "🛠️ الأدوات",
  stickers: "🖼️ الملصقات",
  islamic: "🕌 الإسلاميات",
  owner: "👑 المالك",
};
const SEC_AR = {
  main: "الرئيسية", group: "المجموعات", protect: "الحماية", economy: "الاقتصاد",
  games: "الالعاب", fun: "الترفيه", tools: "الادوات", stickers: "الملصقات", islamic: "الاسلاميات", owner: "المالك",
};
const isOn = (a) => ["on", "تفعيل", "فعل", "شغل", "تشغيل"].includes(a);
const LANGS = { عربي: "ar", انجليزي: "en", فرنسي: "fr", تركي: "tr", اسباني: "es", الماني: "de", روسي: "ru", ياباني: "ja", كوري: "ko", ايطالي: "it", فارسي: "fa", هندي: "hi" };
const CITY_AR = { عمان: "Amman", الاردن: "Jordan", اربد: "Irbid", الزرقاء: "Zarqa", العقبة: "Aqaba", الرياض: "Riyadh", السعودية: "Saudi Arabia", مكة: "Makkah", جدة: "Jeddah", المدينة: "Medina", القاهرة: "Cairo", مصر: "Egypt", دبي: "Dubai", ابوظبي: "Abu Dhabi", الامارات: "United Arab Emirates", بغداد: "Baghdad", العراق: "Iraq", دمشق: "Damascus", سوريا: "Syria", بيروت: "Beirut", لبنان: "Lebanon", الكويت: "Kuwait", الدوحة: "Doha", قطر: "Qatar", فلسطين: "Palestine", القدس: "Jerusalem", الجزائر: "Algeria", المغرب: "Morocco", تونس: "Tunisia", مسقط: "Muscat", عمان_سلطنة: "Oman" };
const registry = {};
const cats = {};
function add(sec, names, desc, fn, opts = {}) {
  const all = names.split(" ");
  const name = all.find((n) => /[\u0600-\u06FF]/.test(n)) || all[0]; // الاسم المعروض عربي
  const c = { sec, name, desc, fn, opts };
  all.forEach((a) => (registry[a] = c));
  (cats[sec] ??= []).push(c);
}

// ═════════════ القوائم ═════════════
function menuText(prefix, pushName, sec) {
  if (sec && cats[sec]) {
    let t = `╭━━『 ${SEC[sec]} 』━━╮\n\n`;
    for (const c of cats[sec]) t += `✦ *${prefix}${c.name}*\n   ↳ ${c.desc}\n`;
    return t + `\n╰━━━━━━━━━━━━╯\n${CONFIG.footer}`;
  }
  let t = `╭━━━『✦』━━━╮\n  ${CONFIG.botName}\n╰━━━『✦』━━━╯\n\n👋 أهلاً *${pushName || "صديقي"}*\n🔰 البادئة: *${prefix}*\n📚 عدد الأوامر: *${Object.values(cats).flat().length}*\n\n`;
  for (const [k, title] of Object.entries(SEC)) t += `┃ ${title} ⟶ ${prefix}قائمة ${SEC_AR[k]} (${cats[k]?.length || 0})\n`;
  return t + `\n📜 كل الأوامر: *${prefix}الكل*\n${CONFIG.footer}`;
}

async function sendMenu(sock, jid, msg, prefix, pushName, sec) {
  await sock.sendMessage(jid, { text: menuText(prefix, pushName, sec) }, { quoted: msg });
  if (sec) return;
  try {
    await sock.sendMessage(jid, {
      text: "👇 اختر قسماً من القائمة التفاعلية",
      footer: CONFIG.footer,
      title: CONFIG.botName,
      buttonText: "📂 فتح الأقسام",
      sections: [{
        title: "الأقسام",
        rows: Object.entries(SEC).map(([k, t]) => ({ title: t, description: `${cats[k]?.length || 0} أمر`, rowId: `${prefix}قائمة ${SEC_AR[k]}` })),
      }],
    });
    await sock.sendMessage(jid, {
      text: "⚡ أزرار سريعة:",
      footer: CONFIG.footer,
      buttons: [
        { buttonId: `${prefix}الكل`, buttonText: { displayText: "📜 كل الأوامر" }, type: 1 },
        { buttonId: `${prefix}بنق`, buttonText: { displayText: "🏓 Ping" }, type: 1 },
        { buttonId: `${prefix}المالك`, buttonText: { displayText: "👑 المالك" }, type: 1 },
      ],
      headerType: 1,
    });
  } catch {
    console.log("الأزرار غير مدعومة، تم الاكتفاء بالنص.");
  }
}

// ═════════════ 🏠 الرئيسية ═════════════
add("main", "menu قائمة اوامر الاوامر", "القائمة الرئيسية", async (c) => {
  const a = c.args[0];
  const sec = Object.keys(SEC).find((k) => k === a || SEC_AR[k] === a);
  await sendMenu(c.sock, c.jid, c.msg, c.prefix, c.pushName, sec);
});
add("main", "allmenu الكل", "عرض كل الأوامر", async (c) => {
  let t = `${CONFIG.botName}\n\n`;
  for (const k of Object.keys(SEC)) {
    t += `*${SEC[k]}*\n` + (cats[k] || []).map((x) => `${c.prefix}${x.name}`).join(" • ") + "\n\n";
  }
  await c.reply(t + CONFIG.footer);
});
add("main", "ping بنق", "سرعة الاستجابة", async (c) => {
  const t = Date.now();
  await c.reply("🏓 ...");
  await c.reply(`⚡ *${Date.now() - t}ms*`);
});
add("main", "info معلومات", "معلومات البوت", async (c) => c.reply(`🤖 *${CONFIG.botName}*\n📌 البادئة: ${c.prefix}\n📚 الأوامر: ${Object.values(cats).flat().length}\n🌐 الوضع: ${db.settings.public ? "عام" : "خاص"}\n⏱️ يعمل منذ: ${Math.floor((Date.now() - startedAt) / 60000)} دقيقة`));
add("main", "owner المالك", "رقم المالك", async (c) => {
  const o = CONFIG.owner[0];
  await c.sock.sendMessage(c.jid, { contacts: { displayName: "المالك", contacts: [{ vcard: `BEGIN:VCARD\nVERSION:3.0\nFN:المالك\nTEL;type=CELL;waid=${o}:+${o}\nEND:VCARD` }] } }, { quoted: c.msg });
});
add("main", "runtime وقت_التشغيل", "مدة التشغيل", async (c) => {
  const s = Math.floor((Date.now() - startedAt) / 1000);
  await c.reply(`⏱️ ${Math.floor(s / 3600)} ساعة ${Math.floor((s % 3600) / 60)} دقيقة ${s % 60} ثانية`);
});
add("main", "profile بروفايل", "ملفك الشخصي", async (c) => {
  const u = c.u;
  await c.reply(`👤 *${c.pushName || num(c.sender)}*\n⭐ المستوى: ${levelOf(u.xp)}\n✨ الخبرة: ${u.xp}\n💰 الرصيد: ${u.money}\n💬 الرسائل: ${u.msgs}`);
});
add("main", "rank ترتيب", "أفضل 10 بالخبرة", async (c) => {
  const top = Object.entries(db.users).sort((a, b) => b[1].xp - a[1].xp).slice(0, 10);
  await c.sock.sendMessage(c.jid, { text: "🏆 *المتصدرون*\n\n" + top.map(([j, u], i) => `${i + 1}. @${num(j)} — ⭐${levelOf(u.xp)} (${u.xp})`).join("\n"), mentions: top.map((x) => x[0]) }, { quoted: c.msg });
});
add("main", "script سورس", "عن البوت", async (c) => c.reply(`✦ ${CONFIG.botName}\nمبني بـ Baileys + Node.js`));

// ═════════════ 👥 المجموعات ═════════════
const G = { group: true, admin: true };
const GB = { group: true, admin: true, botAdmin: true };
add("group", "tagall منشن_الكل", "منشن للجميع", async (c) => {
  const ids = c.meta.participants.map((p) => p.id);
  await c.sock.sendMessage(c.jid, { text: `📢 *${c.text || "نداء للجميع"}*\n\n` + ids.map((i) => `✦ @${num(i)}`).join("\n"), mentions: ids });
}, G);
add("group", "hidetag مخفي", "منشن مخفي مع نص", async (c) => c.sock.sendMessage(c.jid, { text: c.text || "‎", mentions: c.meta.participants.map((p) => p.id) }), G);
add("group", "kick طرد", "طرد عضو (رد/منشن)", async (c) => {
  const t = getTargets(c.msg, c.args); if (!t.length) return c.reply("↩️ منشن العضو أو رد على رسالته");
  await c.sock.groupParticipantsUpdate(c.jid, t, "remove"); await c.reply("تم الطرد ✅");
}, GB);
add("group", "add اضافة", "إضافة رقم: .اضافة 9627xxxx", async (c) => {
  const t = getTargets(c.msg, c.args); if (!t.length) return c.reply("اكتب الرقم مع رمز الدولة");
  await c.sock.groupParticipantsUpdate(c.jid, t, "add"); await c.reply("تمت المحاولة ✅");
}, GB);
add("group", "promote ترقية", "ترقية لمشرف", async (c) => {
  const t = getTargets(c.msg, c.args); if (!t.length) return c.reply("↩️ منشن العضو أو رد عليه");
  await c.sock.groupParticipantsUpdate(c.jid, t, "promote"); await c.reply("تمت الترقية 👑");
}, GB);
add("group", "demote تنزيل", "إزالة الإشراف", async (c) => {
  const t = getTargets(c.msg, c.args); if (!t.length) return c.reply("↩️ منشن العضو أو رد عليه");
  await c.sock.groupParticipantsUpdate(c.jid, t, "demote"); await c.reply("تمت الإزالة ⬇️");
}, GB);
add("group", "link رابط", "رابط المجموعة", async (c) => c.reply("🔗 https://chat.whatsapp.com/" + (await c.sock.groupInviteCode(c.jid))), GB);
add("group", "revoke تغيير_الرابط", "تغيير رابط المجموعة", async (c) => { await c.sock.groupRevokeInvite(c.jid); await c.reply("تم تغيير الرابط 🔄"); }, GB);
add("group", "groupinfo معلومات_المجموعة", "معلومات المجموعة", async (c) => {
  const m = c.meta;
  await c.reply(`👥 *${m.subject}*\n👤 الأعضاء: ${m.participants.length}\n🛡️ المشرفون: ${m.participants.filter((p) => p.admin).length}\n📝 ${m.desc || "بدون وصف"}`);
}, { group: true });
add("group", "admins المشرفين", "قائمة المشرفين", async (c) => {
  const a = c.meta.participants.filter((p) => p.admin).map((p) => p.id);
  await c.sock.sendMessage(c.jid, { text: "🛡️ *المشرفون*\n\n" + a.map((i) => `✦ @${num(i)}`).join("\n"), mentions: a }, { quoted: c.msg });
}, { group: true });
add("group", "setname اسم", "تغيير اسم المجموعة", async (c) => { await c.sock.groupUpdateSubject(c.jid, c.text); await c.reply("✅"); }, GB);
add("group", "setdesc وصف", "تغيير وصف المجموعة", async (c) => { await c.sock.groupUpdateDescription(c.jid, c.text); await c.reply("✅"); }, GB);
add("group", "mute اغلاق", "إغلاق المجموعة (المشرفون فقط)", async (c) => { await c.sock.groupSettingUpdate(c.jid, "announcement"); await c.reply("🔒 تم الإغلاق"); }, GB);
add("group", "unmute فتح", "فتح المجموعة", async (c) => { await c.sock.groupSettingUpdate(c.jid, "not_announcement"); await c.reply("🔓 تم الفتح"); }, GB);
add("group", "del مسح", "حذف رسالة (بالرد)", async (c) => {
  const ci = c.msg.message?.extendedTextMessage?.contextInfo; if (!ci?.stanzaId) return c.reply("↩️ رد على الرسالة");
  await c.sock.sendMessage(c.jid, { delete: { remoteJid: c.jid, fromMe: false, id: ci.stanzaId, participant: ci.participant } });
}, GB);
add("group", "leave خروج", "خروج البوت من المجموعة", async (c) => { await c.reply("👋 مع السلامة"); await c.sock.groupLeave(c.jid); }, { group: true, owner: true });

// ═════════════ 🛡️ الحماية ═════════════
add("protect", "antilink مضاد_الروابط", "منع الروابط: .مضاد_الروابط تفعيل / ايقاف", async (c) => {
  c.g.antilink = isOn(c.args[0]); await c.reply(`🔗 مضاد الروابط: ${c.g.antilink ? "✅ مفعّل" : "❌ متوقف"}`);
}, GB);
add("protect", "welcome ترحيب", "الترحيب: .ترحيب تفعيل / ايقاف", async (c) => {
  c.g.welcome = isOn(c.args[0]); await c.reply(`👋 الترحيب: ${c.g.welcome ? "✅ مفعّل" : "❌ متوقف"}`);
}, G);
add("protect", "warn انذار", "إنذار عضو (3 إنذارات = طرد)", async (c) => {
  const t = getTargets(c.msg, c.args); if (!t.length) return c.reply("↩️ منشن العضو أو رد عليه");
  const w = (c.g.warns[t[0]] = (c.g.warns[t[0]] || 0) + 1);
  if (w >= 3) { await c.sock.groupParticipantsUpdate(c.jid, t, "remove"); c.g.warns[t[0]] = 0; return c.reply("⛔ وصل 3 إنذارات وتم طرده"); }
  await c.sock.sendMessage(c.jid, { text: `⚠️ إنذار @${num(t[0])} (${w}/3)`, mentions: t });
}, GB);
add("protect", "unwarn الغاء_انذار", "حذف إنذارات عضو", async (c) => {
  const t = getTargets(c.msg, c.args); if (!t.length) return c.reply("↩️ منشن العضو");
  c.g.warns[t[0]] = 0; await c.reply("✅ تم التصفير");
}, G);
add("protect", "warns الانذارات", "عدد إنذارات عضو", async (c) => {
  const t = getTargets(c.msg, c.args)[0] || c.sender; await c.reply(`⚠️ الإنذارات: ${c.g.warns[t] || 0}/3`);
}, { group: true });

// ═════════════ 💰 الاقتصاد ═════════════
add("economy", "balance رصيد", "رصيدك", async (c) => c.reply(`💰 رصيدك: *${c.u.money}* عملة`));
add("economy", "daily يومي", "مكافأة يومية", async (c) => {
  const left = c.u.lastDaily + 86400000 - Date.now();
  if (left > 0) return c.reply(`⏳ ارجع بعد ${Math.ceil(left / 3600000)} ساعة`);
  const r = rnd(200, 500); c.u.money += r; c.u.lastDaily = Date.now(); await c.reply(`🎁 حصلت على *${r}* عملة`);
});
add("economy", "work عمل", "اشتغل واكسب (كل 30 دقيقة)", async (c) => {
  const left = c.u.lastWork + 1800000 - Date.now();
  if (left > 0) return c.reply(`⏳ استرح ${Math.ceil(left / 60000)} دقيقة`);
  const r = rnd(50, 200); c.u.money += r; c.u.lastWork = Date.now();
  await c.reply(`💼 اشتغلت كـ ${pick(["مبرمج", "طبّاخ", "سائق", "مصمم", "تاجر"])} وربحت *${r}*`);
});
add("economy", "gamble مقامرة", "قامر بمبلغ: .مقامرة 100", async (c) => {
  const n = parseInt(c.args[0]); if (!n || n < 10) return c.reply("اكتب مبلغاً (10 أو أكثر)");
  if (n > c.u.money) return c.reply("❌ رصيدك لا يكفي");
  if (Math.random() < 0.45) { c.u.money += n; await c.reply(`🎉 ربحت *${n}*!`); } else { c.u.money -= n; await c.reply(`💸 خسرت *${n}*`); }
});
add("economy", "slot سلوت", "ماكينة الحظ: .سلوت 50", async (c) => {
  const n = parseInt(c.args[0]) || 20; if (n > c.u.money) return c.reply("❌ رصيدك لا يكفي");
  const e = ["🍒", "🍋", "🍇", "💎", "7️⃣"]; const r = [pick(e), pick(e), pick(e)];
  let msg = `🎰 | ${r.join(" | ")} |\n`;
  if (r[0] === r[1] && r[1] === r[2]) { c.u.money += n * 5; msg += `🔥 جاكبوت! +${n * 5}`; }
  else if (r[0] === r[1] || r[1] === r[2] || r[0] === r[2]) { c.u.money += n; msg += `✨ ربحت +${n}`; }
  else { c.u.money -= n; msg += `💔 خسرت -${n}`; }
  await c.reply(msg);
});
add("economy", "transfer تحويل", "حوّل لعضو: .تحويل @عضو 100", async (c) => {
  const t = getTargets(c.msg, c.args)[0]; const n = parseInt(c.args.find((a) => /^\d{1,9}$/.test(a)));
  if (!t || !n || n <= 0) return c.reply("مثال: .تحويل @عضو 100");
  if (n > c.u.money) return c.reply("❌ رصيدك لا يكفي");
  c.u.money -= n; udb(t).money += n; await c.sock.sendMessage(c.jid, { text: `✅ حوّلت *${n}* إلى @${num(t)}`, mentions: [t] });
});
add("economy", "top الاغنياء", "أغنى 10", async (c) => {
  const top = Object.entries(db.users).sort((a, b) => b[1].money - a[1].money).slice(0, 10);
  await c.sock.sendMessage(c.jid, { text: "💎 *الأغنياء*\n\n" + top.map(([j, u], i) => `${i + 1}. @${num(j)} — ${u.money}`).join("\n"), mentions: top.map((x) => x[0]) }, { quoted: c.msg });
});

// ═════════════ 🎮 الألعاب ═════════════
add("games", "dice نرد", "رمي النرد", async (c) => c.reply(`🎲 *${rnd(1, 6)}*`));
add("games", "coin عملة", "صورة أو كتابة", async (c) => c.reply(pick(["🪙 صورة", "🪙 كتابة"])));
add("games", "rps حجرة", "حجرة ورقة مقص: .حجرة حجر", async (c) => {
  const o = ["حجر", "ورقة", "مقص"]; const me = c.args[0]; if (!o.includes(me)) return c.reply("اختر: حجر / ورقة / مقص");
  const b = pick(o); const win = (me === "حجر" && b === "مقص") || (me === "ورقة" && b === "حجر") || (me === "مقص" && b === "ورقة");
  await c.reply(`🤖 اخترت: ${b}\n${me === b ? "🤝 تعادل" : win ? "🎉 فزت!" : "😎 فزت أنا"}`);
});
add("games", "guess تخمين", "خمّن رقم من 1 إلى 100", async (c) => {
  games.set(c.jid, { type: "guess", answer: rnd(1, 100), tries: 0 }); await c.reply("🔢 خمنت رقماً بين 1 و 100، أرسل تخمينك!");
});
add("games", "math رياضيات", "سؤال حسابي سريع", async (c) => {
  const a = rnd(2, 30), b = rnd(2, 30), op = pick(["+", "-", "*"]);
  games.set(c.jid, { type: "math", answer: String(eval(`${a}${op}${b}`)), exp: Date.now() + 30000 });
  await c.reply(`🧠 كم ناتج: *${a} ${op} ${b}* ؟ (30 ثانية)`);
});
add("games", "8ball كرة", "اسأل الكرة السحرية", async (c) => c.reply("🎱 " + pick(["نعم بالتأكيد", "لا أظن", "ربما", "اسأل لاحقاً", "مستحيل", "أكيد 100%", "الأمور تبدو جيدة"])));
add("games", "love حب", "نسبة الحب: .حب @عضو", async (c) => c.reply(`❤️ نسبة الحب: *${rnd(0, 100)}%*`));
add("games", "ship توافق", "توافق بين اسمين: .توافق أحمد سارة", async (c) => c.reply(`💞 ${c.text || "أنتما"}: *${rnd(0, 100)}%*`));
add("games", "rate تقييم", "نسبة عشوائية لأي شيء", async (c) => c.reply(`📊 ${c.text || "هذا"}: *${rnd(0, 100)}%*`));
add("games", "choose اختر", "اختيار عشوائي: .اختر أ | ب", async (c) => {
  const o = c.text.split("|").map((x) => x.trim()).filter(Boolean); if (o.length < 2) return c.reply("مثال: .اختر شاي | قهوة");
  await c.reply(`🎯 *${pick(o)}*`);
});
add("games", "truth صراحة", "سؤال صراحة", async (c) => c.reply("🗣️ " + pick(["ما أكبر كذبة قلتها؟", "من أكثر شخص تثق به؟", "ما أكثر موقف محرج مرّ عليك؟", "ما أكبر خوف عندك؟"])));
add("games", "dare تحدي", "تحدي", async (c) => c.reply("🔥 " + pick(["أرسل آخر صورة في معرضك", "اكتب اسمك بالمقلوب", "غنّ مقطعاً صوتياً", "غيّر صورتك لساعة"])));

// ═════════════ 😂 الترفيه ═════════════
const JOKES = ["واحد غبي اشترى ساعة صغيرة؟ قال: عشان الوقت يمشي أخف ⌚", "الطالب: أستاذ ما أستاهل صفر! الأستاذ: صح، بس هذا أقل شي عندي 😂", "قال له: ليش ما تنام بدري؟ قال: عشان ما أفوّت أحلامي 😴"];
const QUOTES = ["من جدّ وجد، ومن زرع حصد 🌱", "الصبر مفتاح الفرج ✨", "القوة ليست في الجسد، بل في الإرادة 🔥", "لا تؤجل عمل اليوم إلى الغد ⏳"];
const FACTS = ["العسل لا يفسد أبداً 🍯", "الأخطبوط لديه 3 قلوب 🐙", "القلب يضخ حوالي 7000 لتر دم يومياً ❤️", "الموز يُصنّف علمياً كتوت 🍌"];
add("fun", "joke نكتة", "نكتة", async (c) => c.reply(pick(JOKES)));
add("fun", "quote اقتباس", "اقتباس", async (c) => c.reply(pick(QUOTES)));
add("fun", "fact معلومة", "معلومة عشوائية", async (c) => c.reply("💡 " + pick(FACTS)));
add("fun", "mock تقليد", "كتابة متناوبة", async (c) => c.reply([...c.text].map((ch, i) => (i % 2 ? ch.toUpperCase() : ch.toLowerCase())).join("") || "اكتب نصاً"));
add("fun", "repeat كرر", "تكرار النص: .كرر 3 مرحبا", async (c) => {
  const n = Math.min(parseInt(c.args[0]) || 3, 10); await c.reply(Array(n).fill(c.args.slice(1).join(" ") || "...").join("\n"));
});
add("fun", "say قل", "البوت يقول نصك", async (c) => c.reply(c.text || "اكتب نصاً"));
add("fun", "emoji ايموجي", "إيموجي عشوائي", async (c) => c.reply(pick(["😎", "🔥", "🍷", "✨", "💀", "🌹", "👑", "🦋"]).repeat(3)));

// ═════════════ 🛠️ الأدوات ═════════════
add("tools", "calc حساب", "آلة حاسبة: .حساب 5*8", async (c) => {
  if (!/^[\d+\-*/().%\s]+$/.test(c.text)) return c.reply("❌ أرقام وعمليات فقط");
  try { await c.reply(`🧮 ${c.text} = *${Function(`"use strict";return (${c.text})`)()}*`); } catch { await c.reply("❌ عملية غير صحيحة"); }
});
add("tools", "time وقت", "الوقت والتاريخ", async (c) => c.reply("🕒 " + new Date().toLocaleString("ar-JO", { timeZone: "Asia/Amman" })));
add("tools", "id هوية", "معرّفك ومعرّف الدردشة", async (c) => c.reply(`🆔 أنت: ${num(c.sender)}\n💬 الدردشة: ${c.jid}`));
add("tools", "tr ترجمة", "ترجمة: .ترجمة انجليزي مرحبا", async (c) => {
  const to = LANGS[c.args[0]] || c.args[0], t = c.args.slice(1).join(" ");
  if (!to || !t) return c.reply("مثال: .ترجمة انجليزي مرحبا\nأو: .ترجمة عربي hello\n\nاللغات: " + Object.keys(LANGS).join("، "));
  const d = await jget(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${to}&dt=t&q=${encodeURIComponent(t)}`);
  await c.reply("🌐 " + d[0].map((x) => x[0]).join(""));
});
add("tools", "weather طقس", "الطقس: .طقس عمان", async (c) => {
  const city = c.text || "Amman"; const d = (await jget(`https://wttr.in/${encodeURIComponent(city)}?format=j1`)).current_condition[0];
  await c.reply(`🌤️ *${city}*\n🌡️ ${d.temp_C}°C (يحس كأنها ${d.FeelsLikeC}°)\n💧 رطوبة ${d.humidity}%\n💨 رياح ${d.windspeedKmph} كم/س\n☁️ ${d.weatherDesc[0].value}`);
});
add("tools", "qr كيوار", "إنشاء QR: .كيوار نص", async (c) => {
  if (!c.text) return c.reply("اكتب النص");
  await c.sock.sendMessage(c.jid, { image: { url: `https://api.qrserver.com/v1/create-qr-code/?size=500x500&data=${encodeURIComponent(c.text)}` }, caption: "✅" }, { quoted: c.msg });
});
add("tools", "pass كلمة_سر", "مولّد كلمة سر: .كلمة_سر 12", async (c) => {
  const n = Math.min(parseInt(c.args[0]) || 12, 40); const s = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%";
  await c.reply("🔐 `" + Array.from({ length: n }, () => s[rnd(0, s.length - 1)]).join("") + "`");
});
add("tools", "b64 تشفير", "ترميز Base64", async (c) => c.reply(Buffer.from(c.text).toString("base64")));
add("tools", "unb64 فك", "فك Base64", async (c) => c.reply(Buffer.from(c.text, "base64").toString("utf8")));
add("tools", "reverse عكس", "عكس النص", async (c) => c.reply([...c.text].reverse().join("") || "اكتب نصاً"));
add("tools", "upper كبير", "أحرف كبيرة", async (c) => c.reply(c.text.toUpperCase() || "اكتب نصاً"));
add("tools", "lower صغير", "أحرف صغيرة", async (c) => c.reply(c.text.toLowerCase() || "اكتب نصاً"));
add("tools", "count عد", "عدّ الكلمات والأحرف", async (c) => c.reply(`📝 كلمات: ${c.args.length}\n🔤 أحرف: ${c.text.length}`));

// ═════════════ 🖼️ الملصقات ═════════════
const pk = (c) => ({ pack: c.u.pack || CONFIG.pack, author: c.u.author || CONFIG.author });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (t) => String(t).replace(/[<>&"']/g, "");
const hexOf = (b) => Buffer.from(b || []).toString("hex");
const COLORS = ["#e11d48", "#7c3aed", "#0ea5e9", "#16a34a", "#ea580c", "#db2777", "#0f766e"];
const NEED = "↩️ رد على صورة أو فيديو قصير بالأمر";
const packCooldown = new Map();
const lastSound = new Map();

function textSvg(text) {
  const lines = []; let cur = "";
  for (const w of esc(text).split(/\s+/)) {
    if ((cur + " " + w).trim().length > 12 && cur) { lines.push(cur); cur = w; } else cur = (cur + " " + w).trim();
  }
  if (cur) lines.push(cur);
  const L = lines.slice(0, 7);
  const size = L.length > 5 ? 52 : L.length > 3 ? 68 : 90;
  const y0 = 256 - ((L.length - 1) * size * 1.1) / 2 + size * 0.3;
  const t = L.map((l, i) => `<text x="256" y="${y0 + i * size * 1.1}" font-size="${size}" font-weight="bold" fill="#fff" text-anchor="middle" font-family="sans-serif">${l}</text>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" rx="60" fill="${pick(COLORS)}"/>${t}</svg>`;
}
const soundSvg = (name) => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" rx="90" fill="#1f2937"/><polygon points="130,210 190,210 260,150 260,362 190,302 130,302" fill="#fbbf24"/><path d="M300 200 Q340 256 300 312" stroke="#fbbf24" stroke-width="22" fill="none" stroke-linecap="round"/><path d="M340 160 Q415 256 340 352" stroke="#fbbf24" stroke-width="22" fill="none" stroke-linecap="round"/><text x="256" y="450" font-size="56" fill="#fff" text-anchor="middle" font-family="sans-serif">${esc(name).slice(0, 16)}</text></svg>`;

async function sendSticker(c, buffer, type = StickerTypes.CROPPED) {
  const st = new Sticker(buffer, { ...pk(c), type, quality: 60 });
  return c.sock.sendMessage(c.jid, await st.toMessage(), { quoted: c.msg });
}

add("stickers", "ملصق sticker s", "صورة/فيديو ← ملصق (بالرد)", async (c) => {
  const m = await getMedia(c.msg); if (!m) return c.reply(NEED);
  await sendSticker(c, m.buffer, StickerTypes.CROPPED);
});
add("stickers", "ملصق_كامل", "ملصق بدون قص (الصورة كاملة)", async (c) => {
  const m = await getMedia(c.msg); if (!m) return c.reply(NEED);
  await sendSticker(c, m.buffer, StickerTypes.FULL);
});
add("stickers", "ملصق_دائري", "ملصق بقصّة دائرية", async (c) => {
  const m = await getMedia(c.msg); if (!m) return c.reply(NEED);
  await sendSticker(c, m.buffer, StickerTypes.CIRCLE);
});
add("stickers", "ملصق_نص", "نص ← ملصق: .ملصق نص مرحبا", async (c) => {
  if (!c.text) return c.reply("مثال: .ملصق نص مرحبا بالجميع");
  await sendSticker(c, await sharp(Buffer.from(textSvg(c.text))).png().toBuffer(), StickerTypes.FULL);
});
add("stickers", "ملصق_ايموجي", "إيموجي ← ملصق: .ملصق ايموجي 😎", async (c) => {
  const e = c.text.trim(); if (!e) return c.reply("مثال: .ملصق ايموجي 😎");
  const cps = [...e].map((ch) => ch.codePointAt(0).toString(16)).filter((x) => x !== "fe0f");
  const base = "https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/";
  let r = await fetch(base + cps.join("-") + ".png");
  if (!r.ok) r = await fetch(base + cps[0] + ".png");
  if (!r.ok) return c.reply("❌ إيموجي غير مدعوم");
  const img = await sharp(Buffer.from(await r.arrayBuffer())).resize(512, 512).png().toBuffer();
  await sendSticker(c, img, StickerTypes.FULL);
});
add("stickers", "ملصق_عكس", "قلب الصورة أفقياً ثم ملصق", async (c) => {
  const m = await getMedia(c.msg, ["imageMessage", "stickerMessage"]); if (!m) return c.reply("↩️ رد على صورة أو ملصق");
  await sendSticker(c, await sharp(m.buffer).flop().png().toBuffer(), StickerTypes.FULL);
});
add("stickers", "ملصق_تدوير", "تدوير 90° ثم ملصق", async (c) => {
  const m = await getMedia(c.msg, ["imageMessage", "stickerMessage"]); if (!m) return c.reply("↩️ رد على صورة أو ملصق");
  await sendSticker(c, await sharp(m.buffer).rotate(90).png().toBuffer(), StickerTypes.FULL);
});
add("stickers", "لصورة toimg", "ملصق ← صورة (بالرد)", async (c) => {
  const m = await getMedia(c.msg, ["stickerMessage"]); if (!m) return c.reply("↩️ رد على ملصق");
  await c.sock.sendMessage(c.jid, { image: await sharp(m.buffer).png().toBuffer() }, { quoted: c.msg });
});
add("stickers", "سرقة", "غيّر اسم/منشئ ملصق: .سرقة اسم | منشئ", async (c) => {
  const m = await getMedia(c.msg, ["stickerMessage"]); if (!m) return c.reply("↩️ رد على ملصق");
  const [p, a] = c.text.split("|").map((x) => x.trim());
  const st = new Sticker(m.buffer, { pack: p || CONFIG.pack, author: a || c.pushName || CONFIG.author, type: StickerTypes.FULL, quality: 100 });
  await c.sock.sendMessage(c.jid, await st.toMessage(), { quoted: c.msg });
});
add("stickers", "اسم_الملصق", "اسم ملصقاتك: .اسم_الملصق اسم | منشئ", async (c) => {
  const [p, a] = c.text.split("|").map((x) => x.trim()); if (!p) return c.reply("مثال: .اسم_الملصق ايرين | بوت");
  c.u.pack = p; c.u.author = a || CONFIG.author; await c.reply(`✅ ملصقاتك القادمة باسم: ${p} • ${c.u.author}`);
});

// 🔊 ملصق بصوت: يُربط الصوت بالملصق، وعند إرسال الملصق في أي دردشة يرد البوت بالصوت
add("stickers", "ملصق_صوت sound", "اربط صوتاً بملصق: .ملصق صوت الاسم (بالرد على صوت)", async (c) => {
  const m = await getMedia(c.msg, ["audioMessage"]); if (!m) return c.reply("↩️ رد على رسالة صوتية بالأمر:\n.ملصق صوت الاسم");
  if (m.buffer.length > 2_000_000) return c.reply("❌ الصوت كبير (الحد 2MB)");
  const name = c.text || "صوت";
  const png = await sharp(Buffer.from(soundSvg(name))).png().toBuffer();
  const buf = await new Sticker(png, { ...pk(c), type: StickerTypes.FULL, quality: 80 }).build();
  const sent = await c.sock.sendMessage(c.jid, { sticker: buf }, { quoted: c.msg });
  const hex = hexOf(sent?.message?.stickerMessage?.fileSha256) || crypto.createHash("sha256").update(buf).digest("hex");
  fs.mkdirSync("sounds", { recursive: true });
  const file = `sounds/${hex}.audio`;
  fs.writeFileSync(file, m.buffer);
  db.sounds[hex] = { file, mime: m.mime, name, by: num(c.sender) };
  save();
  await c.reply(`✅ جاهز! كل من يرسل هذا الملصق يرد عليه البوت بصوت *${name}* 🔊\nأعد توجيه الملصق أو احفظه لتستخدمه.`);
});
add("stickers", "حذف_صوت", "أزل الصوت من ملصق (بالرد على الملصق)", async (c) => {
  const q = unwrap(c.msg.message?.extendedTextMessage?.contextInfo?.quotedMessage);
  const hex = hexOf(q?.stickerMessage?.fileSha256);
  if (!db.sounds[hex]) return c.reply("↩️ رد على ملصق مرتبط بصوت");
  try { fs.unlinkSync(db.sounds[hex].file); } catch { /* تجاهل */ }
  delete db.sounds[hex]; save(); await c.reply("🗑️ تم حذف الصوت");
});

// 📦 حزمة 30 ملصق لشخصية (Giphy Stickers)
add("stickers", "حزمة pack", "30 ملصق لشخصية: .حزمة ايرين", async (c) => {
  if (!CONFIG.giphyKey) return c.reply("⚙️ ضع مفتاح Giphy المجاني في CONFIG.giphyKey داخل index.js");
  if (!c.text) return c.reply("مثال: .حزمة ايرين");
  const left = (packCooldown.get(c.sender) || 0) + 300000 - Date.now();
  if (left > 0 && !c.isOwner) return c.reply(`⏳ انتظر ${Math.ceil(left / 60000)} دقيقة`);
  packCooldown.set(c.sender, Date.now());
  let q = c.text;
  if (/[\u0600-\u06FF]/.test(q)) {
    try { q = (await jget(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=ar&tl=en&dt=t&q=${encodeURIComponent(q)}`))[0].map((x) => x[0]).join(""); } catch { /* نكمل بالنص الأصلي */ }
  }
  const items = (await jget(`https://api.giphy.com/v1/stickers/search?api_key=${CONFIG.giphyKey}&q=${encodeURIComponent(q)}&limit=30&rating=g`)).data || [];
  if (!items.length) return c.reply("❌ ما لقيت ملصقات لهذه الشخصية");
  await c.reply(`📦 جاري إرسال ${items.length} ملصق لـ *${c.text}* ...`);
  let ok = 0;
  for (const it of items) {
    try {
      const url = it.images.fixed_height.webp || it.images.fixed_height.url;
      const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
      const st = new Sticker(buf, { pack: `${c.text} 📦`, author: CONFIG.author, type: StickerTypes.FULL, quality: 50 });
      await c.sock.sendMessage(c.jid, await st.toMessage());
      ok++;
    } catch { /* نتجاوز الملصق الفاشل */ }
    await sleep(1200);
  }
  await c.reply(`✅ تم إرسال ${ok} ملصق`);
});

// ═════════════ 🕌 الإسلاميات ═════════════
add("islamic", "ayah اية", "آية عشوائية", async (c) => {
  const d = (await jget(`https://api.alquran.cloud/v1/ayah/${rnd(1, 6236)}`)).data;
  await c.reply(`📖 ${d.text}\n\n﴿ ${d.surah.name} - ${d.numberInSurah} ﴾`);
});
add("islamic", "prayer صلاة", "مواقيت الصلاة: .صلاة عمان الاردن", async (c) => {
  const city = CITY_AR[c.args[0]] || c.args[0] || "Amman", country = CITY_AR[c.args[1]] || c.args[1] || "Jordan";
  const t = (await jget(`https://api.aladhan.com/v1/timingsByCity?city=${city}&country=${country}&method=4`)).data.timings;
  await c.reply(`🕌 *مواقيت ${c.args[0] || "عمان"}*\n\nالفجر: ${t.Fajr}\nالشروق: ${t.Sunrise}\nالظهر: ${t.Dhuhr}\nالعصر: ${t.Asr}\nالمغرب: ${t.Maghrib}\nالعشاء: ${t.Isha}`);
});
add("islamic", "azkar اذكار", "أذكار الصباح والمساء", async (c) => c.reply("🤲 " + pick(["أصبحنا وأصبح الملك لله والحمد لله", "سبحان الله وبحمده عدد خلقه ورضا نفسه", "اللهم أنت ربي لا إله إلا أنت خلقتني وأنا عبدك", "حسبي الله لا إله إلا هو عليه توكلت وهو رب العرش العظيم"])));
add("islamic", "dua دعاء", "دعاء", async (c) => c.reply("🤲 " + pick(["اللهم اغفر لنا ذنوبنا وإسرافنا في أمرنا", "ربنا آتنا في الدنيا حسنة وفي الآخرة حسنة وقنا عذاب النار", "اللهم إني أسألك العفو والعافية", "يا مقلب القلوب ثبت قلبي على دينك"])));
add("islamic", "istighfar استغفار", "استغفار", async (c) => c.reply("أستغفر الله العظيم وأتوب إليه 🤍"));

// ═════════════ 👑 المالك ═════════════
const O = { owner: true };
add("owner", "public عام", "وضع عام (الكل يستخدم)", async (c) => { db.settings.public = true; await c.reply("🌐 الوضع: عام"); }, O);
add("owner", "self خاص", "وضع خاص (المالك فقط)", async (c) => { db.settings.public = false; await c.reply("🔒 الوضع: خاص"); }, O);
add("owner", "setprefix بادئة", "تغيير البادئة", async (c) => { if (!c.args[0]) return c.reply("اكتب البادئة"); db.settings.prefix = c.args[0]; await c.reply(`✅ البادئة: ${c.args[0]}`); }, O);
add("owner", "ban حظر", "حظر مستخدم من البوت", async (c) => {
  const t = getTargets(c.msg, c.args); if (!t.length) return c.reply("↩️ منشن أو رد"); udb(t[0]).banned = true; await c.reply("⛔ تم الحظر");
}, O);
add("owner", "unban الغاء_حظر", "فك الحظر", async (c) => {
  const t = getTargets(c.msg, c.args); if (!t.length) return c.reply("↩️ منشن أو رد"); udb(t[0]).banned = false; await c.reply("✅ تم فك الحظر");
}, O);
add("owner", "broadcast اذاعة bc", "إذاعة لكل المجموعات", async (c) => {
  if (!c.text) return c.reply("اكتب الرسالة");
  const gs = Object.keys(await c.sock.groupFetchAllParticipating());
  for (const g of gs) { await c.sock.sendMessage(g, { text: `📢 *إذاعة*\n\n${c.text}\n\n${CONFIG.footer}` }); await new Promise((r) => setTimeout(r, 1500)); }
  await c.reply(`✅ أُرسلت إلى ${gs.length} مجموعة`);
}, O);
add("owner", "stats احصائيات", "إحصائيات البوت", async (c) => c.reply(`📊 المستخدمون: ${Object.keys(db.users).length}\n👥 المجموعات: ${Object.keys(db.groups).length}`), O);
add("owner", "restart ريستارت", "إعادة تشغيل", async (c) => { await c.reply("🔄"); save(); process.exit(0); }, O);

// ═════════════ التشغيل ═════════════
process.on("unhandledRejection", (e) => console.error("unhandledRejection:", e?.message || e));
process.on("uncaughtException", (e) => console.error("uncaughtException:", e?.message || e));

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState("session");
  const { version } = await fetchLatestBaileysVersion();
  const sock = makeWASocket({
    version, auth: state, logger: pino({ level: "silent" }),
    printQRInTerminal: false, browser: Browsers.ubuntu("Chrome"),
  });

  if (!sock.authState.creds.registered) {
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(CONFIG.botNumber);
        console.log(`\n🔑 كود الربط: ${code}\nواتساب ← الأجهزة المرتبطة ← ربط برقم الهاتف\n`);
      } catch (e) {
        console.error("فشل طلب كود الربط:", e?.message || e);
      }
    }, 5000);
  }

  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", ({ connection, lastDisconnect }) => {
    if (connection === "open") console.log(`✅ ${CONFIG.botName} يعمل الآن`);
    if (connection === "close") {
      if (lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) setTimeout(start, 3000);
      else console.log("❌ تم تسجيل الخروج، احذف مجلد session وأعد التشغيل");
    }
  });

  // ترحيب / وداع
  sock.ev.on("group-participants.update", async ({ id, participants, action }) => {
    if (!gdb(id).welcome) return;
    const ids = participants.map((p) => (typeof p === "string" ? p : p.id));
    if (action === "add") await sock.sendMessage(id, { text: `🌹 أهلاً بك ${ids.map((i) => "@" + num(i)).join(" ")} في المجموعة!\n${CONFIG.footer}`, mentions: ids });
    if (action === "remove") await sock.sendMessage(id, { text: `👋 وداعاً ${ids.map((i) => "@" + num(i)).join(" ")}`, mentions: ids });
  });

  sock.ev.on("messages.upsert", async ({ messages }) => {
    const msg = messages[0];
    if (!msg?.message || msg.key.remoteJid === "status@broadcast") return;
    msg.message = unwrap(msg.message);
    const m = msg.message;
    const jid = msg.key.remoteJid;
    const fromMe = msg.key.fromMe;
    const prefix = db.settings.prefix;

    if (m.stickerMessage && !fromMe) {
      const snd = db.sounds[Buffer.from(m.stickerMessage.fileSha256 || []).toString("hex")];
      if (snd && fs.existsSync(snd.file) && Date.now() - (lastSound.get(jid) || 0) > 3000) {
        lastSound.set(jid, Date.now());
        await sock.sendMessage(jid, { audio: fs.readFileSync(snd.file), mimetype: snd.mime || "audio/ogg; codecs=opus", ptt: true }, { quoted: msg });
      }
      return;
    }

    const body = m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption || m.videoMessage?.caption ||
      m.listResponseMessage?.singleSelectReply?.selectedRowId || m.buttonsResponseMessage?.selectedButtonId ||
      m.templateButtonReplyMessage?.selectedId || "";
    if (fromMe && !body.startsWith(prefix)) return;

    const isGroup = jid.endsWith("@g.us");
    const sender = isGroup ? msg.key.participant || sock.user.id : fromMe ? sock.user.id : jid;
    const senderN = num(sender);
    const isOwner = fromMe || CONFIG.owner.includes(senderN);
    const u = udb(sender);
    const g = isGroup ? gdb(jid) : null;
    if (u.banned && !isOwner) return;
    u.msgs++; u.xp += 2;

    let meta = null, isAdmin = isOwner, isBotAdmin = false;
    if (isGroup) {
      try {
        meta = await sock.groupMetadata(jid);
        isAdmin = isAdmin || meta.participants.some((p) => num(p.id) === senderN && p.admin);
        isBotAdmin = meta.participants.some((p) => num(p.id) === num(sock.user.id) && p.admin);
      } catch { /* تجاهل */ }
    }

    const reply = (text) => sock.sendMessage(jid, { text }, { quoted: msg });

    // مضاد الروابط
    if (isGroup && g.antilink && isBotAdmin && !isAdmin && /chat\.whatsapp\.com\/\w+/i.test(body)) {
      await sock.sendMessage(jid, { delete: msg.key });
      await sock.groupParticipantsUpdate(jid, [sender], "remove");
      return reply(`🚫 تم طرد @${senderN} لنشر رابط`);
    }

    // الألعاب (إجابات بدون بادئة)
    const gm = games.get(jid);
    if (gm && !body.startsWith(prefix)) {
      if (gm.type === "math" && Date.now() > gm.exp) games.delete(jid);
      else if (gm.type === "math" && body.trim() === gm.answer) { games.delete(jid); u.money += 50; return reply("🎉 صحيح! +50 عملة"); }
      else if (gm.type === "guess" && /^\d+$/.test(body.trim())) {
        const n = parseInt(body); gm.tries++;
        if (n === gm.answer) { games.delete(jid); u.money += 100; return reply(`🎉 صح! الرقم ${n} في ${gm.tries} محاولات (+100)`); }
        return reply(n < gm.answer ? "⬆️ أكبر" : "⬇️ أصغر");
      }
    }

    if (!body.startsWith(prefix)) return;
    if (!db.settings.public && !isOwner) return;

    const [cmdRaw, ...args] = body.slice(prefix.length).trim().split(/\s+/);
    const nz = (x) => (x || "").toLowerCase().replace(/[أإآ]/g, "ا").replace(/ـ/g, "");
    let cmd = registry[nz(cmdRaw)];
    let cargs = args;
    const two = registry[nz(cmdRaw) + "_" + nz(args[0])];
    if (two) { cmd = two; cargs = args.slice(1); }
    if (!cmd) return;

    const o = cmd.opts;
    if (o.owner && !isOwner) return reply("👑 للمالك فقط");
    if (o.group && !isGroup) return reply("❌ للمجموعات فقط");
    if (o.admin && !isAdmin) return reply("❌ للمشرفين فقط");
    if (o.botAdmin && !isBotAdmin) return reply("❌ يجب أن أكون مشرفاً");

    try {
      await cmd.fn({ sock, jid, msg, args: cargs, text: cargs.join(" "), reply, isGroup, isAdmin, isBotAdmin, isOwner, sender, pushName: msg.pushName, u, g, meta, prefix });
    } catch (e) {
      console.error(e);
      await reply("⚠️ حدث خطأ أثناء تنفيذ الأمر");
    }
  });
}

start();
