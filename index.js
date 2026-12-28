import makeWASocket, { useMultiFileAuthState, fetchLatestBaileysVersion, DisconnectReason,
  Browsers, generateWAMessageFromContent, proto } from 'baileys'
import pino from 'pino'
import fs from 'fs'

const BOT = '⟡ 𝑬𝒓𝒆𝒏 / 𝑩𝒐𝒕 ⟡'
const OWNER = '962796163926'
const CHANNEL = 'https://whatsapp.com/channel/0029VbAyOwm3mFY0ohjZCB04'
const DIR = process.env.DATA_DIR || './data'
const PHONE = (process.env.PHONE_NUMBER || '').replace(/\D/g, '')
fs.mkdirSync(DIR, { recursive: true })
const DB = `${DIR}/db.json`
const db = fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB)) : { self: false, banned: [], groups: {} }
const save = () => fs.writeFileSync(DB, JSON.stringify(db))
const num = j => (j || '').split('@')[0].split(':')[0]
const pick = a => a[Math.floor(Math.random() * a.length)]
const sleep = ms => new Promise(r => setTimeout(r, ms))
const started = Date.now()

const box = (title, lines) =>
  `╭━━━〔 ✦ ${title} ✦ 〕━━━⬣\n` + lines.map(l => `┃ ◈ ${l}`).join('\n') +
  `\n╰━━━━━━━━━━━━⬣\n   ${BOT}`

const SECTIONS = {
  'م1': ['👑 المطور', ['خاص', 'عام', 'اذاعة نص', 'حظر @', 'فكحظر @', 'المحظورين', 'المجموعات', 'انضم رابط', 'غادر', 'الحالة', 'ضبطالبايو نص', 'اعادةتشغيل']],
  'م2': ['🛡️ المجموعات', ['طرد @', 'ترقية @', 'تنزيل @', 'قفل', 'فتح', 'منشن نص', 'الرابط', 'اسم نص', 'وصف نص', 'ترحيب تشغيل/ايقاف', 'منعالروابط تشغيل/ايقاف']],
  'م3': ['🧰 الأدوات', ['بنج', 'الوقت', 'احسب 5*3', 'ايدي', 'زخرفة text', 'المطور', 'القناة']],
  'م4': ['🎮 الترفيه', ['نرد', 'عملة', 'اختر أ|ب', 'نسبة اسم', 'لغز', 'حكمة']],
  'م5': ['🕌 الإسلاميات', ['ذكر', 'دعاء', 'تسبيح']]
}
const sectionText = k => box(SECTIONS[k][0], SECTIONS[k][1].map(c => '.' + c))
const mainText = name => box('القائمة الرئيسية', [`أهلاً ${name}`, ...Object.entries(SECTIONS).map(([k, v]) => `.${k} ⟵ ${v[0]}`), 'اضغط الزر أو اكتب رمز القسم'])

async function sendMenu(sock, jid, text, quoted) {
  const buttons = [
    { name: 'single_select', buttonParamsJson: JSON.stringify({ title: '📜 قائمة الأقسام',
      sections: [{ title: 'الأقسام', rows: Object.entries(SECTIONS).map(([k, v]) => ({ id: '.' + k, title: v[0] })) }] }) },
    { name: 'cta_url', buttonParamsJson: JSON.stringify({ display_text: '📢 قناة البوت', url: CHANNEL }) }
  ]
  const msg = generateWAMessageFromContent(jid, { interactiveMessage: proto.Message.InteractiveMessage.create({
    body: { text }, footer: { text: BOT }, nativeFlowMessage: { buttons } }) }, { userJid: sock.user.id, quoted })
  const nodes = [{ tag: 'biz', attrs: {}, content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' },
    content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }] }]
  try { await sock.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes: nodes }) }
  catch (e) { console.error(e); await sock.sendMessage(jid, { text: `${text}\n${CHANNEL}` }) }
}

async function handle(sock, m) {
  const jid = m.key.remoteJid
  if (!m.message || jid === 'status@broadcast') return
  const msg = m.message.ephemeralMessage?.message || m.message
  let body = msg.conversation || msg.extendedTextMessage?.text || msg.imageMessage?.caption || ''
  const flow = msg.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson
  if (flow) body = JSON.parse(flow).id || ''
  const group = jid.endsWith('@g.us')
  const ids = m.key.fromMe ? [sock.user.id] : (group ? [m.key.participant, m.key.participantAlt] : [jid, m.key.remoteJidAlt]).filter(Boolean)
  const isOwner = m.key.fromMe || ids.some(i => num(i) === OWNER)
  if (!isOwner && ids.some(i => db.banned.includes(num(i)))) return
  const reply = (title, ...lines) => sock.sendMessage(jid, { text: box(title, lines) }, { quoted: m })
  const set = group ? (db.groups[jid] ||= {}) : {}

  let meta, isAdmin = false, botAdmin = false
  const loadAdmins = async () => {
    meta = await sock.groupMetadata(jid)
    const admin = list => meta.participants.some(p => p.admin && [p.id, p.phoneNumber, p.lid].some(x => x && list.includes(num(x))))
    isAdmin = isOwner || admin(ids.map(num))
    botAdmin = admin([num(sock.user.id), num(sock.user.lid)])
  }
  if (set.antilink && /chat\.whatsapp\.com|https?:\/\//i.test(body)) {
    await loadAdmins()
    if (!isAdmin && botAdmin) return sock.sendMessage(jid, { delete: m.key })
  }

  body = body.trim()
  if (!body.startsWith('.') || (db.self && !isOwner)) return
  const [cmd, ...args] = body.slice(1).trim().split(/\s+/)
  const text = args.join(' ')
  const ctx = msg.extendedTextMessage?.contextInfo
  const target = ctx?.mentionedJid?.[0] || ctx?.participant

  if (!cmd || ['اوامر', 'الاوامر', 'منيو', 'menu'].includes(cmd)) return sendMenu(sock, jid, mainText(m.pushName || ''), m)
  if (SECTIONS[cmd]) return sendMenu(sock, jid, sectionText(cmd), m)

  // ===== المطور =====
  if (SECTIONS['م1'][1].some(c => c.split(' ')[0] === cmd) && cmd !== 'المجموعات' || cmd === 'المجموعات') {
    if (!isOwner) return reply('تنبيه', 'هذا الأمر للمطور فقط')
    if (cmd === 'خاص' || cmd === 'عام') { db.self = cmd === 'خاص'; save(); return reply('الوضع', `تم تفعيل الوضع ال${cmd}`) }
    if (cmd === 'حظر' || cmd === 'فكحظر') {
      if (!target) return reply('تنبيه', 'رد على رسالة الشخص أو منشنه')
      db.banned = db.banned.filter(x => x !== num(target))
      if (cmd === 'حظر') db.banned.push(num(target))
      save(); return reply('المطور', `تم ${cmd === 'حظر' ? 'الحظر' : 'فك الحظر'}`)
    }
    if (cmd === 'المحظورين') return reply('المحظورين', ...(db.banned.length ? db.banned : ['لا يوجد']))
    if (cmd === 'اعادةتشغيل') { await reply('المطور', 'جاري إعادة التشغيل'); return process.exit(1) }
    if (cmd === 'الحالة') return reply('الحالة', `مدة التشغيل: ${Math.floor((Date.now() - started) / 60000)} دقيقة`, `الذاكرة: ${Math.round(process.memoryUsage().rss / 1e6)} MB`, `الوضع: ${db.self ? 'خاص' : 'عام'}`)
    if (cmd === 'ضبطالبايو' && text) { await sock.updateProfileStatus(text); return reply('المطور', 'تم تغيير البايو') }
    if (cmd === 'انضم') {
      const code = text.match(/chat\.whatsapp\.com\/([\w-]+)/)?.[1]
      if (!code) return reply('تنبيه', 'أرسل رابط المجموعة')
      await sock.groupAcceptInvite(code); return reply('المطور', 'تم إرسال طلب الانضمام')
    }
    if (cmd === 'غادر' && group) return sock.groupLeave(jid)
    const all = Object.values(await sock.groupFetchAllParticipating())
    if (cmd === 'المجموعات') return reply('المجموعات', `العدد: ${all.length}`, ...all.map(g => g.subject))
    if (cmd === 'اذاعة' && text) {
      for (const g of all) { await sock.sendMessage(g.id, { text: box('إذاعة المطور', [text]) }); await sleep(5000) }
      return reply('المطور', `تمت الإذاعة إلى ${all.length} مجموعة`)
    }
    return reply('تنبيه', 'أكمل الأمر بالشكل الصحيح')
  }

  // ===== المجموعات =====
  if (SECTIONS['م2'][1].some(c => c.split(' ')[0] === cmd)) {
    if (!group) return reply('تنبيه', 'للمجموعات فقط')
    await loadAdmins()
    if (!isAdmin) return reply('تنبيه', 'للمشرفين فقط')
    if (cmd === 'ترحيب' || cmd === 'منعالروابط') {
      set[cmd === 'ترحيب' ? 'welcome' : 'antilink'] = text === 'تشغيل'; save()
      return reply('الإعدادات', `${cmd}: ${text === 'تشغيل' ? 'مفعل' : 'متوقف'}`)
    }
    if (cmd === 'منشن') return sock.sendMessage(jid, { text: box('منشن جماعي', [text || 'تنبيه للجميع', ...meta.participants.map(p => '@' + num(p.id))]), mentions: meta.participants.map(p => p.id) })
    if (!botAdmin) return reply('تنبيه', 'ارفع البوت مشرفاً أولاً')
    const action = { 'طرد': 'remove', 'ترقية': 'promote', 'تنزيل': 'demote' }[cmd]
    if (action) {
      if (!target) return reply('تنبيه', 'رد على رسالة العضو أو منشنه')
      await sock.groupParticipantsUpdate(jid, [target], action)
    } else if (cmd === 'قفل' || cmd === 'فتح') await sock.groupSettingUpdate(jid, cmd === 'قفل' ? 'announcement' : 'not_announcement')
    else if (cmd === 'الرابط') return reply('رابط المجموعة', 'https://chat.whatsapp.com/' + await sock.groupInviteCode(jid))
    else if (cmd === 'اسم' && text) await sock.groupUpdateSubject(jid, text)
    else if (cmd === 'وصف' && text) await sock.groupUpdateDescription(jid, text)
    else return reply('تنبيه', 'اكتب النص بعد الأمر')
    return reply('تم', `نُفذ أمر ${cmd}`)
  }

  // ===== عام =====
  const simple = {
    'بنج': () => `السرعة: ${Math.max(0, Date.now() - Number(m.messageTimestamp) * 1000)} ms`,
    'الوقت': () => new Date().toLocaleString('ar-JO', { timeZone: 'Asia/Amman' }),
    'احسب': () => /^[\d+\-*/(). ]+$/.test(text) && !text.includes('**') ? `${text} = ${Function('return ' + text)()}` : 'مثال: .احسب 5*3',
    'ايدي': () => num(ids.at(-1)),
    'زخرفة': () => text ? text.replace(/[a-z]/gi, c => String.fromCodePoint((c <= 'Z' ? 0x1d468 - 65 : 0x1d482 - 97) + c.charCodeAt())) : 'اكتب نصاً بالإنجليزية',
    'المطور': () => `wa.me/${OWNER}`,
    'القناة': () => CHANNEL,
    'نرد': () => `🎲 ${pick([1, 2, 3, 4, 5, 6])}`,
    'عملة': () => pick(['صورة', 'كتابة']),
    'اختر': () => text ? pick(text.split('|')) : 'مثال: .اختر شاي|قهوة',
    'نسبة': () => `${text || 'أنت'}: ${Math.floor(Math.random() * 101)}%`,
    'لغز': () => pick(['شيء كلما أخذت منه كبر؟ (الحفرة)', 'له أسنان ولا يعض؟ (المشط)']),
    'حكمة': () => pick(['من جدّ وجد', 'في التأني السلامة']),
    'ذكر': () => pick(['سبحان الله وبحمده', 'أستغفر الله', 'لا إله إلا الله']),
    'دعاء': () => pick(['ربنا آتنا في الدنيا حسنة وفي الآخرة حسنة وقنا عذاب النار', 'رب اشرح لي صدري ويسر لي أمري']),
    'تسبيح': () => 'سبحان الله 33 • الحمد لله 33 • الله أكبر 34'
  }
  if (Object.hasOwn(simple, cmd)) return reply(cmd, simple[cmd]())
}

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState(`${DIR}/auth`)
  const { version } = await fetchLatestBaileysVersion()
  const sock = makeWASocket({ version, auth: state, logger: pino({ level: 'silent' }), browser: Browsers.ubuntu('Chrome') })
  sock.ev.on('creds.update', saveCreds)
  let asked = false
  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr && !state.creds.registered && !asked) {
      asked = true
      if (!PHONE) return console.log('أضف المتغير PHONE_NUMBER في Railway')
      try { console.log('🔑 كود الاقتران:', await sock.requestPairingCode(PHONE)) } catch (e) { console.error(e) }
    }
    if (connection === 'open') console.log('✅ البوت متصل')
    if (connection === 'close') {
      if (lastDisconnect?.error?.output?.statusCode === DisconnectReason.loggedOut) fs.rmSync(`${DIR}/auth`, { recursive: true, force: true })
      setTimeout(start, 5000)
    }
  })
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return
    for (const m of messages) await handle(sock, m).catch(e => console.error(e))
  })
  sock.ev.on('group-participants.update', async ({ id, participants, action }) => {
    if (action !== 'add' || !db.groups[id]?.welcome) return
    const who = participants.map(p => p.id || p)
    await sock.sendMessage(id, { text: box('أهلاً وسهلاً', who.map(j => `نورت @${num(j)}`)), mentions: who }).catch(console.error)
  })
}
start()
