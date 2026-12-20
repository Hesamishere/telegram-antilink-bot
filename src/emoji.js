// Central registry for Telegram Premium custom emoji.
//
// Two sources are merged:
//   1. BUILTIN_EMOJI  - hard-coded entries ("fallback emoji": "custom_emoji_id").
//   2. premium_emojis - D1 table filled from the sudo panel ("💎 افزودن ایموجی پرمیوم").
// Entries from the panel override built-in ones. index.js refreshes the D1 copy
// (cached for CACHE_MS) before every webhook update, so every module's tg()
// helper picks the new emoji up automatically through applyCustomEmojiPayload().
const BUILTIN_EMOJI = Object.freeze({
  "♟": "5435966190436503384",
  "🎰": "5235989279024373566",
  "🎯": "6287439449664000621",
  "7⃣": "5825830190189649326",
});

const VS16 = "\uFE0F";
const NEWS_EMOJI = Object.freeze(Object.fromEntries([["👀","5210956306952758910"],["🙂","5461117441612462242"],["⚡️","5456140674028019486"],["☄️","5224607267797606837"],["🛍","5229064374403998351"],["⛔️","5260293700088511294"],["🚫","5240241223632954241"],["❗️","5274099962655816924"],["‼️","5440660757194744323"],["⁉️","5314504236132747481"],["❓","5436113877181941026"],["⚠️","5447644880824181073"],["🌐","5447410659077661506"],["💬","5443038326535759644"],["💭","5467538555158943525"],["📊","5231200819986047254"],["🔼","5449683594425410231"],["🔽","5447183459602669338"],["🕯","5451882707875276247"],["📈","5244837092042750681"],["📉","5246762912428603768"],["✔️","5206607081334906820"],["❌","5210952531676504517"],["🆒","5222079954421818267"],["🔔","5458603043203327669"],["🥸","5391112412445288650"],["🤡","5269531045165816230"],["🫦","5395444514028529554"],["📌","5397782960512444700"],["💵","5409048419211682843"],["💸","5233326571099534068"],["💱","5402186569006210455"],["▶️","5264919878082509254"],["🔴","5411225014148014586"],["🟢","5416081784641168838"],["➡️","5416117059207572332"],["🔥","5424972470023104089"],["💥","5276032951342088188"],["🎙","5294339927318739359"],["🎤","5224736245665511429"],["📣","5424818078833715060"],["🤫","5431609822288033666"],["👎","5449875686837726134"],["🗣️","5460795800101594035"],["🔍","5231012545799666522"],["🛡","5251203410396458957"],["🔗","5271604874419647061"],["🖥","5282843764451195532"],["©","5323442290708985472"],["ℹ️","5334544901428229844"],["👍","5337080053119336309"],["⏸","5359543311897998264"],["💯","5341498088408234504"],["🔄","5375338737028841420"],["🔝","5415655814079723871"],["🆕","5382357040008021292"],["🔜","5440621591387980068"],["📍","5391032818111363540"],["➕","5397916757333654639"],["💎","5427168083074628963"],["⭐️","5438496463044752972"],["✨","5325547803936572038"],["👑","5217822164362739968"],["🗑","5445267414562389170"],["🔖","5222444124698853913"],["✉️","5253742260054409879"],["🔒","5296369303661067030"],["😮","5303479226882603449"],["📎","5305265301917549162"],["⚙️","5341715473882955310"],["🎮","5361741454685256344"],["🔈","5388632425314140043"],["⌛","5386367538735104399"],["⬇️","5406745015365943482"],["☀️","5402477260982731644"],["🌧","5399913388845322366"],["🌛","5449569374065152798"],["❄️","5449449325434266744"],["🌈","5409109841538994759"],["💧","5393512611968995988"],["🗓","5413879192267805083"],["💡","5422439311196834318"],["🥇","5440539497383087970"],["🥈","5447203607294265305"],["🥉","5453902265922376865"],["🎵","5463107823946717464"],["🆓","5406756500108501710"],["✏️","5395444784611480792"],["🚨","5395695537687123235"],["🏠","5416041192905265756"],["🚩","5460755126761312667"],["🎉","5461151367559141950"]].map(([glyph, id]) => [String(glyph).replaceAll("\uFE0F", ""), id]).filter(([glyph], index, all) => all.findIndex(([g]) => g === glyph) === index)));

const GAME_EMOJI = Object.freeze(Object.fromEntries([["👍","5465465194056525619"],["🥰","5465262274031659421"],["👋","5462910521739063094"],["👎","5465225015190367274"],["😂","5463121572137022242"],["🤟","5463412289883353404"],["😴","5462990652943904884"],["💩","5465198330558557107"],["🤝","5463256910851546817"],["🗡","5463277406435422003"],["🛡","5465154440287757794"],["🌡","5463054218459884779"],["😵","5463274047771000031"],["👉","5463392464314315076"],["🤕","5463156928307801722"],["💊","5463081281048818043"],["🚫","5462882007451185227"],["⚰","5463186335948878489"],["⬆","5463122435425448565"],["🔝","5463071033256848094"],["❓","5463139580934892960"],["👌","5463423955014529788"],["🔓","5465443379917629504"],["🪙","5463046637842608206"],["⛔","5463358164705489689"],["🤬","5463335865235288297"],["🛠","5462921117423384478"],["💪","5463413771647069835"],["🎣","5463406036410969564"],["💀","5463250708918711044"],["⏫","5462995330163289902"],["🙈","5463345378587849154"],["🖕","5462957817918926146"],["📦","5463172695132745432"],["🔮","5463092727136661235"],["😭","5463137996091962323"],["📀","5462956611033117422"],["🎂","5454089058345042483"],["⌛","5454415424319931791"],["🔇","5462990730253319917"],["☝","5453958478454341679"],["🧙‍♀","5454136337345037322"],["👥","5453957997418004470"],["🍽","5454246314277619140"],["🥹","5453966029006846697"],["🚑","5453870826761765894"],["⚔","5454014806950429357"],["👏","5454092060527181056"],["🪖","5454168390685965478"],["✋","5454380420336466255"],["❌","5454350746407419714"],["🔋","5454125707300978880"],["🛍","5453901475648390219"],["🎖","5229045747130843073"],["✉","5454113432284446338"],["🔫","5454177848203951217"],["🧠","5226639745106330551"],["💣","5226813248900187912"],["😱","5454182632797521992"],["🕹","5453921696354419743"],["🌜","5226662903569989373"],["👁","5228822494730797152"],["💔","5226829990682707583"],["🏆","5226431245918942763"],["👾","5226893221191237996"],["🙏","5228878926306101271"],["⭐","5226928895189594190"],["👑","5229011542011299168"],["🛒","5226656353744862682"],["😈","5228962845672096235"],["⁉","5226618356169194833"],["🔄","5226702984204797593"],["0⃣","5226929552319594190"],["🔙","5253997076169115797"],["🔥","5256047523620995497"],["💋","5253922906378881072"],["🙅‍♂","5258160767789711124"],["⏱","5373236586760651455"],["🤙","5373110220232870002"],["😨","5373153324524650873"],["😎","5372965329511139384"],["💰","5375312095346704820"],["🖥","5375099322666859339"],["🚩","5373304760776541441"],["☀","5373021138316186413"],["🔪","5373239082136650704"],["🗑","5372825386591732174"],["💸","5373174941095050893"],["😧","5375331860786200544"],["🤜","5375161616872520280"],["😡","5373261050894370026"],["❗","5373059848856421989"]].map(([glyph,id]) => [normalizeEmoji(glyph), id])));

// NewsEmoji takes priority; the secondary pack only fills glyphs absent from News.
const SECONDARY_EMOJI = Object.freeze(Object.fromEntries([["❤‍🔥","4956222745814762495"],["🔮","4958624886663678191"],["🎁","4958699241137505132"],["🥂","4956619819836244992"],["💀","4958642964181025908"],["🆗","4956649845952611245"],["🎄","4956601110958703616"],["☃","4956398762164487204"],["🍪","4956390086330549100"],["🛷","4958472535583753086"],["🗿","4958910411794547716"],["🪩","4956247175588742152"],["👁","4958808208752772190"],["🧝","4956582878822531899"],["💙","4956656232568980478"],["🧠","4958937938239947673"],["🐦‍⬛","4958830950604604428"],["😥","4956282956961285265"],["🍾","4956304066725545076"],["🪅","4956614279328433146"],["🤭","4956252273714922652"],["🌕","4956273117191213833"],["🚗","4958801766301828295"],["🦌","4956761150030087025"],["🍭","4956555872068174842"],["☕","4956252540002894879"],["🌲","4956557431141305086"],["🍨","4956420821116519533"],["🕷","4958923223681991654"],["🧤","4956379112689107750"],["🎀","4956722293460960020"],["🫐","4958990289596318519"],["🦄","4956529835976426308"],["🌙","4958941455818163141"],["🎩","4956564307383944011"],["💫","4956259055468282692"],["⚰","4958724224962265918"],["🧦","4958668411862254755"],["🧹","4956591954088428445"],["👋","4958832114540741368"],["🌟","4956745198521549627"],["🍲","4958644823901864780"],["💰","4958926882994127612"],["🍃","4956468890390496140"],["🍽","4956726373679891220"],["🍑","4956214684161147887"],["💍","4958564417819116436"],["💌","4958503072801228000"],["🪦","4956214142995268150"],["💋","4956680567853679460"],["🥶","4956750494216225777"],["☠","4956461073550017373"],["😂","4956635852949160911"],["💐","4956353063712457393"],["💃","4958861891549004661"],["🌺","4956283708580563433"],["🌩","4956233646441760046"],["😱","4956228595560219648"],["🦋","4958719848390591540"],["🍄","4958799300990600199"],["😵‍💫","4956500084737966923"],["👅","4956260073375532310"],["✅","4958610528588008305"],["💝","4958839553424098323"],["🎏","4956499169909932961"],["🧶","4958558095627256768"],["🎆","4958488079070397388"],["💕","4956539525422646612"],["🪟","4956494239287477123"],["💩","4956505651015582631"],["🧩","4958903389523018769"],["🏡","4958485609464202497"],["❤","4956376789111800962"],["💖","4958577444454925201"],["🍰","4958931508673905639"],["🧸","4956708038464504901"],["👈","4956304191279596468"],["🦴","4956357289960276851"],["🧪","4956561910792192697"],["👼","4958963647914181913"],["👻","4956285860359177035"],["🥳","4956425077429109847"],["🐸","4956488741729338655"],["🐈‍⬛","4956598503913554822"],["🍬","4958563494401147639"],["🎈","4956234552679859009"],["🃏","4956525562483967357"],["🎶","4958562566688211974"],["🌹","4958597497657230624"]].map(([glyph, id]) => [String(glyph).replaceAll("\uFE0F", ""), id]).filter(([glyph], index, all) => all.findIndex(([g]) => g === glyph) === index)));
const EXTRA_EMOJI = Object.freeze(Object.fromEntries([
  ["❤","5285439518130857782"],
  ["🗓","5287606810168028257"],
  ["💌","5285184156555306745"],
  ["📫","5287533898803211359"],
  ["🧪","5256169350368353876"],
  ["📡","5256134032852278918"],
  ["💖","5255877597534905292"],
  ["💋","5289850733011693663"],
  ["💓","5256227233642605352"],
  ["🥂","5260567255145539253"],
  ["📼","5271721134889395048"],
  ["✍","5258500400918587241"],
  ["📞","5285238101344544669"],
  ["🔓","5291873529464122510"],
  ["💔","5278454020111887994"],
  ["🍭","5287295223175604777"],
  ["💊","5305715161087110779"],
  ["🎈","5278651867780377852"],
  ["🚹","5292122921035133343"],
  ["🃏","5280939169793732849"],
  ["🎭","5276239041052828276"],
  ["🕯","5276412965753480690"],
  ["🫶","5285338659413846416"],
  ["🧩","5265120027853481187"],
  ["💣","5280569974404966639"],
  ["🏟","5879489656159999729"]
].map(([glyph,id]) => [normalizeEmoji(glyph), id])));

const PEOPLE_EMOJI = Object.freeze(Object.fromEntries([["🙏","5472189549473963781"],["👤","5373012449597335010"],["👶","5379601719703379510"],["🫵","5357423427709838027"],["💋","5420273668427096000"],["🧠","5237799019329105246"],["💄","5425119671437237058"],["🦻","5472248558029642850"],["👀","5424885441100782420"],["🧑‍💻","5190458330719461749"],["👮‍♂","5377754411319698237"],["👨‍💻","5190498849440931467"],["👩‍⚕","5431602426354344379"],["👁","5424892643760937442"],["👄","5391137757047298749"],["🧟‍♂","5190733157086796387"],["🎓","5375163339154399459"],["🧟","5190680981824085932"],["🤰","5386381480198938366"],["🧛‍♂","5190548452018233240"],["🤦‍♂","5282785636363807099"],["👨‍👩‍👧‍👦","5386539642369614675"],["💅","5373334855612375386"],["🐶","5283020991981693429"],["💃","5190799832159100491"],["🐞","5368487491097601104"],["🪿","5271913686863208405"],["🙉","5465507121527266133"],["🕸","5445388468215619925"],["🦀","5222474515887435551"],["🐳","5431815452437257407"],["✊","5472404692975753822"],["👎","5472309400536358507"],["🤛","5469724332735340531"],["🎃","5370610867094166617"],["💀","5370971163310693562"],["🤑","5373303394976929925"],["🥴","5370571834431380930"],["😠","5370752953202252786"],["😩","5370553005294754329"],["😖","5370843963559254781"],["🥺","5373230475022179039"],["🙂","5371073319107827779"],["😃","5370601486885591701"],["😌","5370699111492229743"],["🥳","4956545207664379197"],["🔜","4956507210088711059"],["🦴","4956357289960276851"],["👈","4956304191279596468"],["📈","4956599758044005301"],["👍","4956222114454570075"],["🫦","4956601622059813135"],["😱","4956228595560219648"],["❤‍🔥","4956429969396859866"],["🪩","4956648660541637813"]].map(([glyph,id]) => [normalizeEmoji(glyph), id])));

const PARTY_EMOJI = Object.freeze(Object.fromEntries([["🥂","4956619819836244992"],["🛷","4958472535583753086"],["🆗","4956649845952611245"],["💀","4958642964181025908"],["👀","4958801057632225440"],["🎁","4958699241137505132"],["💬","4956475826762679249"],["✔","4956721670690702265"],["🎤","4956441587283395517"],["🚫","4956337889593000947"],["🦄","4956529835976426308"],["⚰","4958724224962265918"],["👑","4958725487682650920"],["👍","4956582500865410174"],["❌","4958526153955476488"],["💵","4956601935592424315"],["💋","4956680567853679460"],["🍪","4958757777246782720"],["📌","4956232383721374836"],["💍","4958564417819116436"],["▶","4956583802240500602"],["⏸","4956442665320186933"],["🍭","4956344843145053173"],["🍃","4956468890390496140"]].map(([glyph,id]) => [normalizeEmoji(glyph), id])));

const MARKET_EMOJI = Object.freeze(Object.fromEntries([
  ["🐳","5400362079783770689"],
  ["🌎","5224450179368767019"],
  ["🎯","5310278924616356636"],
  ["⛏","5197371802136892976"],
  ["🛒","5312361253610475399"],
  ["📤","5445355530111437729"],
  ["🍀","5305699699204837855"],
  ["🐻","5411089297476441876"],
  ["🧾","5444856076954520455"],
  ["🏷","5240228673738527951"],
  ["❤","5267102644886853973"],
  ["💰","5287231198098117669"],
  ["🧮","5190741648237161191"],
  ["🛡","5197288647275071607"],
  ["🖼","5262517101578443800"],
  ["🪙","5264713049637409446"],
  ["🚀","5195033767969839232"],
  ["🗓","5274055917766202507"],
  ["🛍","5278702045883292456"],
  ["🪣","5399909394525737759"],
  ["💬","5303138782004924588"],
  ["⌨","5298975240708187753"],
  ["👛","5215420556089776398"],
  ["🗺","5235794253149394263"],
  ["🧲","5202106638508512484"],
  ["🏦","5238132025323444613"],
  ["🏆","5188344996356448758"]
].map(([glyph,id]) => [normalizeEmoji(glyph), id])));

// Existing packs take priority; this pack only fills unmapped glyphs.
// Existing packs keep priority; imported packs only fill remaining glyphs.
const PACK_EMOJI = Object.freeze({ ...PEOPLE_EMOJI, ...PARTY_EMOJI, ...MARKET_EMOJI, ...EXTRA_EMOJI, ...GAME_EMOJI, ...SECONDARY_EMOJI, ...NEWS_EMOJI });

const CACHE_MS = 30000;
export const EMOJI_PANEL_CALLBACK = "sudo:emoji";
const EMOJI_PANEL_BUTTON = "➕ افزودن ایموجی پرمیوم";
const EMOJI_MANAGE_BUTTON = "💎 مدیریت تمام ایموجی‌های ربات";

let dynamicEmoji = {};
let disabledEmoji = new Set();
let loadedAt = 0;
let tableReady = false;
let patternCache = { key: "", pattern: null };

function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Emoji may arrive with or without the variation selector; store them without it.
export function normalizeEmoji(value) {
  return String(value ?? "").replaceAll(VS16, "").trim();
}

function registry() {
  const map = { ...PACK_EMOJI, ...BUILTIN_EMOJI, ...dynamicEmoji };
  // Retire the broken control-knobs emoji even if an old D1 entry still exists.
  delete map["🎛"];
  for (const glyph of disabledEmoji) delete map[glyph];
  return map;
}

function fallbackPackedEmoji(glyph) {
  const value = normalizeEmoji(glyph);
  if (/[✔✅☑]/u.test(value)) return "✔";
  if (/[✖❌⛔🚫]/u.test(value)) return "❌";
  if (/[⚠🚨🛑]/u.test(value)) return "⚠";
  if (/[⌚⏰⏱⏳🕒🕘📅]/u.test(value)) return "⌛";
  if (/[⚙🛠🧰🔧🔨]/u.test(value)) return "⚙";
  if (/[👤👥👮🧑👨👩]/u.test(value)) return "👑";
  if (/[🎲🎯🎮🏆⚽🏀]/u.test(value)) return "🎮";
  if (/[🔗🌐📡]/u.test(value)) return "🔗";
  if (/[📊📈📉📋📝📚]/u.test(value)) return "📊";
  if (/[🔒🔐🔓🗝🔑]/u.test(value)) return "🔒";
  if (/[🐱🐶🐸🦊🐼🐍🐢🐉🦋]/u.test(value)) return "🥸";
  if (/[🍎🍇🍋🍕🍔🍟🍰☕🥤]/u.test(value)) return "🎉";
  if (/[🌙☀🌧❄🌈🌸🌹🌿🌳]/u.test(value)) return "✨";
  if (/[➡⬅⬆⬇↩↪]/u.test(value)) return "➡";
  if (/[\u{1F600}-\u{1F64F}]/u.test(value)) return "🙂";
  return "✨";
}

function replaceUnmappedEmoji(value, map = registry()) {
  return String(value ?? "").replace(
    /(?:\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?)*)|(?:\p{Regional_Indicator}{2})|(?:[0-9#*]\uFE0F?\u20E3)/gu,
    glyph => glyph
  );
}

function replaceLegacyControlEmoji(payload) {
  const next = { ...payload };
  const map = registry();
  const replace = (value, field) => {
    if (typeof value !== "string") return value;
    const result = value.replaceAll("🎛️", "⚙️").replaceAll("🎛", "⚙️");
    if ((field === "text" && Array.isArray(payload.entities)) ||
        (field === "caption" && Array.isArray(payload.caption_entities))) return result;
    return replaceUnmappedEmoji(result, map);
  };
  for (const field of ["text", "caption"]) next[field] = replace(next[field], field);
  if (Array.isArray(next.entities) && typeof payload.text === "string" && payload.text !== next.text) delete next.entities;
  if (Array.isArray(next.caption_entities) && typeof payload.caption === "string" && payload.caption !== next.caption) delete next.caption_entities;
  if (next.reply_markup?.inline_keyboard) {
    next.reply_markup = { ...next.reply_markup, inline_keyboard: next.reply_markup.inline_keyboard.map(row => row.map(button =>
      button && typeof button.text === "string" ? { ...button, text: replace(button.text) } : button
    )) };
  }
  return next;
}

function registryPattern(map) {
  const keys = Object.keys(map).sort((a, b) => b.length - a.length);
  if (!keys.length) return null;
  const key = keys.join("\u0000");
  if (patternCache.key !== key) {
    patternCache = {
      key,
      pattern: new RegExp("(" + keys.map((glyph) => [...glyph].map((char) => escapeRegExp(char) + VS16 + "?").join("")).join("|") + ")", "gu"),
    };
  }
  return patternCache.pattern;
}

export async function ensureEmojiTable(env) {
  if (tableReady) return;
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS premium_emojis (" +
    "id INTEGER PRIMARY KEY AUTOINCREMENT, fallback TEXT NOT NULL UNIQUE, " +
    "emoji_id TEXT NOT NULL, created_by TEXT, created_at INTEGER NOT NULL)"
  ).run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS premium_emoji_disabled (fallback TEXT PRIMARY KEY, created_by TEXT, created_at INTEGER NOT NULL)").run();
  tableReady = true;
}

// Refresh the in-memory copy of the panel-registered emoji from D1.
export async function loadCustomEmoji(env, { force = false } = {}) {
  if (!env?.DB) return;
  if (!force && Date.now() - loadedAt < CACHE_MS) return;
  try {
    await ensureEmojiTable(env);
    const rows = await env.DB.prepare("SELECT fallback, emoji_id FROM premium_emojis").all();
    const disabledRows = await env.DB.prepare("SELECT fallback FROM premium_emoji_disabled").all();
    disabledEmoji = new Set((disabledRows.results || []).map(row => normalizeEmoji(row.fallback)));
    const next = {};
    for (const row of rows.results || []) {
      const fallback = normalizeEmoji(row.fallback);
      const emojiId = String(row.emoji_id || "").trim();
      if (fallback && emojiId) next[fallback] = emojiId;
    }
    dynamicEmoji = next;
    patternCache = { key: "", pattern: null };
    loadedAt = Date.now();
  } catch (error) {
    console.log("custom emoji load error", error?.message || String(error));
    loadedAt = Date.now() - CACHE_MS + 5000; // retry in ~5s
  }
}

export async function listCustomEmoji(env, limit = 30) {
  await ensureEmojiTable(env);
  const rows = await env.DB.prepare(
    "SELECT id, fallback, emoji_id FROM premium_emojis ORDER BY id DESC LIMIT ?"
  ).bind(limit).all();
  return rows.results || [];
}

export async function saveCustomEmoji(env, fallback, emojiId, userId) {
  await ensureEmojiTable(env);
  await env.DB.prepare("DELETE FROM premium_emoji_disabled WHERE fallback=?").bind(normalizeEmoji(fallback)).run();
  await env.DB.prepare(
    "INSERT INTO premium_emojis(fallback, emoji_id, created_by, created_at) VALUES(?,?,?,?) " +
    "ON CONFLICT(fallback) DO UPDATE SET emoji_id=excluded.emoji_id, created_by=excluded.created_by, created_at=excluded.created_at"
  ).bind(normalizeEmoji(fallback), String(emojiId), String(userId ?? ""), Math.floor(Date.now() / 1000)).run();
  await loadCustomEmoji(env, { force: true });
}

export async function deleteCustomEmoji(env, id) {
  await ensureEmojiTable(env);
  await env.DB.prepare("DELETE FROM premium_emojis WHERE id=?").bind(Number(id)).run();
  await loadCustomEmoji(env, { force: true });
}

export async function resetCustomEmoji(env, fallback, userId) {
  await ensureEmojiTable(env);
  const glyph = normalizeEmoji(fallback);
  await env.DB.prepare("DELETE FROM premium_emojis WHERE fallback=?").bind(glyph).run();
  await env.DB.prepare("INSERT INTO premium_emoji_disabled(fallback,created_by,created_at) VALUES(?,?,?) ON CONFLICT(fallback) DO UPDATE SET created_by=excluded.created_by,created_at=excluded.created_at")
    .bind(glyph, String(userId ?? ""), Math.floor(Date.now()/1000)).run();
  await loadCustomEmoji(env, { force: true });
}

export function customEmoji(fallback) {
  const value = String(fallback ?? "");
  const id = registry()[normalizeEmoji(value)];
  return id ? '<tg-emoji emoji-id="' + id + '">' + escapeHtml(value) + "</tg-emoji>" : escapeHtml(value);
}

// Replace registered glyphs with <tg-emoji> tags, leaving existing <tg-emoji> tags alone.
function replaceOutsideTags(html, pattern, map) {
  return html
    .split(/(<tg-emoji\b[^>]*>[\s\S]*?<\/tg-emoji>)/g)
    .map((part, index) => index % 2 ? part : part.replace(pattern, (match, glyph) =>
      '<tg-emoji emoji-id="' + map[normalizeEmoji(glyph)] + '">' + escapeHtml(glyph) + "</tg-emoji>"))
    .join("");
}

// Adds the "premium emoji" entry to the sudo main panel without touching index.js.
function injectSudoPanelButton(payload) {
  const rows = payload?.reply_markup?.inline_keyboard;
  if (!Array.isArray(rows)) return payload;
  const flat = rows.flat();
  if (!flat.some((button) => button?.callback_data === "sudo:stats")) return payload;
  const hasAdd = flat.some((button) => button?.callback_data === EMOJI_PANEL_CALLBACK);
  const hasManage = flat.some((button) => button?.callback_data === "sudo:emoji:managepage:0");
  if (hasAdd && hasManage) return payload;
  const next = [];
  for (const row of rows) {
    next.push(row);
    if (Array.isArray(row) && row.some((button) => button?.callback_data === "sudo:stats")) {
      if (!hasManage) next.push([{ text: EMOJI_MANAGE_BUTTON, callback_data: "sudo:emoji:managepage:0" }]);
      if (!hasAdd) next.push([{ text: EMOJI_PANEL_BUTTON, callback_data: EMOJI_PANEL_CALLBACK }]);
    }
  }
  return { ...payload, reply_markup: { ...payload.reply_markup, inline_keyboard: next } };
}

const COMMON_EMOJI = new Set(
  [..."😀 😃 😄 😁 😆 😅 😂 🙂 🙃 😉 😊 😍 🥰 😎 🤔 😴 😭 😢 😡 🤯 🥳 🤝 👋 🙏 👍 👎 👏 💪 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 💯 🔥 ✨ ⭐ 🌟 ⚡ 💡 🎉 🎊 🏁 🚀 🎯 🎲 🎰 🏆 🥇 🥈 🥉 ⚽ 🏀 🎮 🎵 🎧 📌 📍 📎 📋 📊 📈 📉 📁 📂 📝 📢 📣 🔔 🔕 🔒 🔓 🔑 🔗 ⚙️ 🛠️ 🧩 💎 💰 💵 💳 🛒 🎁 🗑️ 🧹 🧰 🧪 🧬 🩺 🚫 ⛔ ⚠️ ❗ ❓ ✅ ☑️ ✔️ ❌ ✖️ ➕ ➖ ➡️ ⬅️ ⬆️ ⬇️ 🔄 🔃 🔁 🔂 ♻️ 🔍 🔎 🕒 ⏰ ⏳ ⌛ 📅 🗓️ 🌍 🌎 🌏 🌈 ☀️ 🌤️ ⛅ 🌧️ 🌦️ ⛈️ 🌩️ 🌨️ ❄️ 💧 ☔ 🌊 🌙 🌑 🌕 🌸 🌹 🌷 🍀 🌱 🌳 🍎 🍕 ☕ 🥤 🍔 🍟 🍰 🧁 🐱 🐶 🦊 🐼 🐸 🦋 🕊️ 🐦 🐧 🐢 🐍 🐉 🦄 👑 🎩 🧠 🫀 🫶 🫡 🫠 🫥 🫨 🫣 🫢 🫤 🩵 🩷 🩶 🩹 🫧 🪄 🪙 🪫 🪩 🪐 🛡️ 🗝️ 🧭 🪶 🪷 🪻 🪸 🪼 🪽 🪿 🫎 🫏 🫐 🫑 🫒 🫓 🫔 🫕 🫖 🫗 🫘 🫙 🫚 🫛".split(" "), ...["⚠","⭐","🗑","❤","☀","☔","⚙","➡","⬅","✔"]].flatMap(g => [g, g + VS16])
);

function premiumButtonIcon(button, kind, map) {
  if (button?.icon_custom_emoji_id) return button;
  const choices = {
    enabled: ["🟢", "✅", "✔️"],
    disabled: ["🔴", "❌", "⛔"],
    close: ["❌", "✖️", "🗑️"],
    back: ["➡️"],
    destructive: ["🗑️", "❌", "⛔"],
    game: ["🎮"],
    gameQuiz: ["🧠", "❓"],
    gameWord: ["🔤", "🔎"],
    gameSumDice: ["🎲", "➕"],
    gameOddEven: ["⚖️", "🎯"],
    gameSilence: ["🤫", "🔕"],
    gameArena: ["⚔️", "🏟️"],
    gameWheel: ["🎡", "🔄"],
    gameDice: ["🎲", "🎯"],
    gameSlot: ["🎰"],
    folder: ["📁", "📂"],
    settings: ["⚙️", "🛠️"],
    stats: ["📊", "📈"],
    generic: [],
  };
  const label = String(button?.text || "");
  const glyphs = label.match(/(?:\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?)*)|(?:\p{Regional_Indicator}{2})|(?:[0-9#*]\uFE0F?\u20E3)/gu) || [];
  // Use the icon already assigned to this specific button before any category fallback.
  const candidates = kind === "back"
    ? ["➡️", "➡"]
    : [...glyphs, ...(choices[kind] || choices.generic)];
  for (const glyph of candidates) {
    const id = map[normalizeEmoji(glyph)];
    if (!id) continue;

    // Telegram renders icon_custom_emoji_id beside the button label.
    // Remove the matching ordinary glyph from the label to avoid showing it twice.
    let removed = false;
    const emojiPattern = /(?:\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?)*)|(?:\p{Regional_Indicator}{2})|(?:[0-9#*]\uFE0F?\u20E3)/gu;
    const cleanText = label.replace(
      emojiPattern,
      current => {
        if (!removed && normalizeEmoji(current) === normalizeEmoji(glyph)) {
          removed = true;
          return "";
        }
        return current;
      }
    ).replace(/\s{2,}/g, " ").trim();
    return {
      ...button,
      ...(removed ? { text: cleanText } : {}),
      icon_custom_emoji_id: String(id),
    };
  }
  return button;
}

function colorizeInlineKeyboard(payload) {
  const rows = payload?.reply_markup?.inline_keyboard;
  if (!Array.isArray(rows)) return payload;

  const callbackOf = button => String(button?.callback_data || "");
  const buttonText = button => String(button?.text || "").replace(/^‹\\s*/, "").trim();
  const isBack = button => /بازگشت/u.test(buttonText(button)) || callbackOf(button) === "p:home";
  const isClose = button => callbackOf(button) === "p:close" ||
    callbackOf(button) === "menu:close" ||
    /بستن(?:\\s|‌)*پنل/u.test(buttonText(button)) || /^بستن$/u.test(buttonText(button));
  const gameKind = button => {
    const callback = callbackOf(button);
    const label = buttonText(button);
    const value = (callback + " " + label).toLowerCase();
    if (/اسلات/u.test(label) || /slot/i.test(callback)) return "gameSlot";
    if (/casino|کازینو|قمار|شرط/i.test(value)) return null;
    if (/quiz|کوییز|سوال|سؤال/u.test(value)) return "gameQuiz";
    if (/word|حدس.?کلمه|کلمه/u.test(value)) return "gameWord";
    if (/sum.?dice|مجموع.?تاس/u.test(value)) return "gameSumDice";
    if (/even|odd|زوج.?فرد|فرد.?زوج/u.test(value)) return "gameOddEven";
    if (/silence|سکوت/u.test(value)) return "gameSilence";
    if (/arena|آرنا|میدان/u.test(value)) return "gameArena";
    if (/wheel|spin|چرخ|گردونه/u.test(value)) return "gameWheel";
    if (/dice|تاس/u.test(value)) return "gameDice";
    if (/^p:game:/i.test(callback) || /^(?:بازی|games?)$/iu.test(label)) return "game";
    return null;
  };
  const isGame = button => Boolean(gameKind(button));
  const destructiveCallback = /(?:^|:)(?:delete|remove|cancel)(?::|$)|(?:^|:)delete$/i;
  const destructiveLabel = /^(?:حذف|پاکسازی|لغو)(?:\\s|‌|$)|حذف لینک قوانین|قطع\\s*اتصال|خاموش‌کردن\\s*عضویت/u;
  const map = registry();

  return {
    ...payload,
    reply_markup: {
      ...payload.reply_markup,
      inline_keyboard: rows.flatMap(row => {
        const processed = row.map(button => {
          if (!button || typeof button !== "object") return button;

          const callback = callbackOf(button);
          const label = buttonText(button);
          const back = isBack(button);
          const close = isClose(button);
          const withBackSign = back
            ? {
                ...button,
                // Persian back navigation uses the requested right-pointing arrow (→).
                text: "➡️ " + String(button.text || "")
                  .replace(/^[\\s‹<➡️↪️🔙⬅️]+/u, "")
                  .trim(),
              }
            : button;
          const state = /(?:^|[:_])(?:off|disable|disabled|inactive)(?:$|[:_])/i.test(callback) ||
            /(?:غیرفعال|خاموش)(?:\\s|‌|\\)|\\]|$)/u.test(label) ? "disabled" :
            /(?:^|[:_])(?:on|enable|enabled|active)(?:$|[:_])/i.test(callback) ||
            /(?:فعال|روشن)(?:\\s|‌|\\)|\\]|$)/u.test(label) ? "enabled" : null;

          let result = withBackSign;
          let iconKind = "generic";
          if (close) {
            result = { ...withBackSign, style: "danger" };
            iconKind = "close";
          } else if (back) {
            const { style, ...transparent } = withBackSign;
            result = transparent;
            iconKind = "back";
          } else if (isGame(button)) {
            result = { ...withBackSign, style: "primary" };
            iconKind = gameKind(button) || "game";
          } else if (callback.startsWith("p:folder:") || /(?:^|:)(?:details?|settings|manage|open|info)(?:$|:)/i.test(callback)) {
            result = { ...withBackSign, style: "primary" };
            iconKind = callback.startsWith("p:folder:") ? "folder" : "settings";
          } else if (state === "enabled") {
            result = { ...withBackSign, style: "success" };
            iconKind = "enabled";
          } else if (state === "disabled") {
            result = { ...withBackSign, style: "danger" };
            iconKind = "disabled";
          } else if (destructiveCallback.test(callback) || destructiveLabel.test(label)) {
            result = { ...withBackSign, style: "danger" };
            iconKind = "destructive";
          } else if (/آمار|گزارش|وضعیت/u.test(label)) {
            iconKind = "stats";
          }
          return premiumButtonIcon(result, iconKind, map);
        });

        const outputRows = [];
        let compactRow = [];
        const flushCompactRow = () => {
          if (compactRow.length) outputRows.push(compactRow);
          compactRow = [];
        };
        for (const button of processed) {
          const label = buttonText(button);
          const singleRow = isBack(button) || isClose(button) || [...label].length > 20;
          if (singleRow) {
            flushCompactRow();
            outputRows.push([button]);
          } else {
            compactRow.push(button);
          }
        }
        flushCompactRow();
        return outputRows;
      })
    }
  };
}
function cleanEmojiText(value, map = {}) {
  return String(value ?? "").replace(
    /(?:\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?)*)|(?:\p{Regional_Indicator}{2})|(?:[0-9#*]\uFE0F?\u20E3)/gu,
    glyph => glyph
  );
}
function cleanInlineKeyboardLabels(payload) {
  const rows = payload?.reply_markup?.inline_keyboard;
  if (!Array.isArray(rows)) return payload;
  const map = registry();
  const clean = value => replaceUnmappedEmoji(String(value ?? ""), map)
    .replace(/\s{2,}/g, " ").trim();
  return { ...payload, reply_markup: { ...payload.reply_markup,
    inline_keyboard: rows.map(row => row.map(button =>
      button && typeof button.text === "string" && !String(button.callback_data || "").startsWith("sudo:emoji")
        ? { ...button, text: (String(button.callback_data || "") === "p:game:casino" || /اسلات/u.test(button.text)) ? "اسلات" : (clean(button.text) || "انتخاب") } : button
    ))
  }};
}

// Convert registered fallback glyphs in message text/captions and add
// registered custom-emoji icons to eligible inline-keyboard buttons.
const RTL_MARK = "\u200F";
const ARABIC_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/u;

// Add directional marks around Persian/Arabic lines so emoji and punctuation
// stay in the correct visual position. Existing Telegram entity offsets are
// adjusted to account for the inserted Unicode marks.
function withRtlDirection(value) {
  if (typeof value !== "string" || !ARABIC_SCRIPT_RE.test(value)) {
    return { text: value, mapOffset: (offset) => offset };
  }
  let text = "";
  const insertions = [];
  let originalOffset = 0;
  const lines = value.split("\n");
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const rtl = ARABIC_SCRIPT_RE.test(line);
    if (rtl) {
      text += RTL_MARK;
      insertions.push({ offset: originalOffset, before: true });
    }
    text += line.replace(/^\u200F+|\u200F+$/gu, "");
    originalOffset += line.length;
    if (rtl) {
      text += RTL_MARK;
      insertions.push({ offset: originalOffset, before: false });
    }
    if (index < lines.length - 1) {
      text += "\n";
      originalOffset += 1;
    }
  }
  const mapOffset = (offset) => offset + insertions.reduce((count, item) =>
    count + (item.before ? (item.offset <= offset ? 1 : 0) : (item.offset < offset ? 1 : 0)), 0);
  return { text, mapOffset };
}

function applyRtlToPayload(payload) {
  const next = { ...payload };
  for (const field of ["text", "caption", "question", "description"]) {
    if (typeof next[field] !== "string") continue;
    const result = withRtlDirection(next[field]);
    next[field] = result.text;
    const entitiesField = field === "caption" ? "caption_entities" : field === "text" ? "entities" : null;
    if (entitiesField && Array.isArray(next[entitiesField])) {
      next[entitiesField] = next[entitiesField].map((entity) => {
        const start = result.mapOffset(entity.offset);
        const end = result.mapOffset(entity.offset + entity.length);
        return { ...entity, offset: start, length: end - start };
      });
    }
  }
  if (next.reply_markup?.inline_keyboard) {
    next.reply_markup = {
      ...next.reply_markup,
      inline_keyboard: next.reply_markup.inline_keyboard.map((row) =>
        row.map((button) => typeof button.text === "string"
          ? { ...button, text: withRtlDirection(button.text).text }
          : button)
      ),
    };
  }
  return next;
}

function addCustomEmojiEntities(text, entities, map) {
  const pattern = registryPattern(map);
  if (!pattern || typeof text !== "string") return entities || [];
  const result = [...(entities || [])];
  const occupied = result.filter(entity => Number.isInteger(entity.offset) && Number.isInteger(entity.length))
    .map(entity => [entity.offset, entity.offset + entity.length]);
  pattern.lastIndex = 0;
  for (const match of text.matchAll(pattern)) {
    const glyph = match[1];
    const offset = match.index;
    const length = match[0].length; // Telegram entity offsets use UTF-16 code units.
    if (occupied.some(([start, end]) => offset < end && offset + length > start)) continue;
    const id = map[normalizeEmoji(glyph)];
    if (!id) continue;
    result.push({ type: "custom_emoji", offset, length, custom_emoji_id: String(id) });
    occupied.push([offset, offset + length]);
  }
  return result.sort((a, b) => a.offset - b.offset);
}

export function applyCustomEmojiPayload(method, payload = {}) {
  if (!payload || typeof payload !== "object") return payload;
  payload = replaceLegacyControlEmoji(payload);
  payload = colorizeInlineKeyboard(payload);
  payload = cleanInlineKeyboardLabels(payload);
  if (method === "answerCallbackQuery" && typeof payload.text === "string") {
    const text = payload.text.trim();
    if (text && !/^[✅⚠️🔒🎉⏳🔕🗑️🚫⚡🏁]/u.test(text)) {
      const prefix = /ادمین|سودو|دسترسی/u.test(text) ? "🔒 " :
        /ناموفق|خطا|نامعتبر|پیدا نشد|هنوز/u.test(text) ? "⚠️ " :
        /لغو|حذف/u.test(text) ? "🗑️ " :
        /ذخیره|ثبت|تأیید|تایید|موفق|انجام شد/u.test(text) ? "✅ " : "";
      if (prefix) payload = { ...payload, text: prefix + text };
    }
  }
  // Callback popups are plain Bot API text: never convert them to HTML/custom emoji.
  if (method === "answerCallbackQuery") return applyRtlToPayload(payload);
  payload = applyRtlToPayload(payload);
  const map = registry();
  if (payload.entities || payload.caption_entities) {
    if (!payload.parse_mode) {
      if (typeof payload.text === "string") {
        payload.entities = addCustomEmojiEntities(payload.text, payload.entities, map);
      }
      if (typeof payload.caption === "string") {
        payload.caption_entities = addCustomEmojiEntities(payload.caption, payload.caption_entities, map);
      }
    }
    return payload;
  }
  if (payload.parse_mode && payload.parse_mode !== "HTML") return payload;
  const pattern = registryPattern(map);
  if (!pattern) return payload;

  const fields = ["text", "caption"].filter((field) => typeof payload[field] === "string");
  const replaced = {};
  let changed = false;
  for (const field of fields) {
    const cleaned = cleanEmojiText(payload[field], map);
    const base = payload.parse_mode ? cleaned : escapeHtml(cleaned);
    const out = replaceOutsideTags(base, pattern, map);
    replaced[field] = out;
    if (out !== payload[field]) changed = true;
  }
  if (!changed) return payload;
  const next = { ...payload, ...replaced, parse_mode: "HTML" };
  return next;
}

// Read-only snapshot for channel-post custom emoji conversion.
export function getCustomEmojiRegistry() {
  return registry();
}

const SOURCE_EMOJI = new Set(["7⃣","7️⃣","ℹ️","↩️","↪️","⌛","⌨️","⏭","⏰","⏱","⏱️","⏳","⏹","☀","☀️","☑️","☔","☕","♟","♻️","⚔️","⚖️","⚙","⚙️","⚠","⚠️","⚡","⚪","⚽","⛅","⛈️","⛔","✅","✉️","✍️","✏️","✔","✔️","✖️","✨","❄️","❌","❓","❔","❗","❤","❤️","➕","➖","➡","➡️","⬅","⬅️","⬆️","⬇️","⭐","🅰️","🅱️","🆔","🌈","🌊","🌍","🌎","🌏","🌐","🌑","🌕","🌙","🌟","🌤️","🌦️","🌧️","🌨️","🌩️","🌱","🌳","🌷","🌸","🌹","🌿","🍀","🍇","🍋","🍎","🍔","🍕","🍟","🍰","🎁","🎉","🎊","🎙","🎚","🎛","🎛️","🎡","🎣","🎧","🎨","🎩","🎬","🎮","🎯","🎰","🎱","🎲","🎵","🏀","🏁","🏅","🏆","🏓","🏛️","🏟️","🏠","🏷","🐉","🐍","🐛","🐢","🐦","🐧","🐱","🐶","🐸","🐼","👋","👍","👎","👏","👑","👤","👥","👮","💎","💔","💙","💚","💛","💜","💡","💧","💪","💬","💯","💰","💳","💵","💻","📁","📂","📅","📈","📉","📊","📋","📌","📍","📎","📏","📖","📘","📚","📜","📝","📢","📣","📥","📦","📨","📭","🔁","🔂","🔃","🔄","🔇","🔊","🔍","🔎","🔐","🔑","🔒","🔓","🔔","🔕","🔗","🔙","🔢","🔤","🔥","🔬","🔴","🔵","🔹","🕊️","🕒","🕘","🖤","🗂","🗑","🗑️","🗓","🗓️","🗝️","😀","😁","😂","😃","😄","😅","😆","😉","😊","😍","😎","😡","😢","😭","😴","🙂","🙃","🙏","🚀","🚧","🚨","🚪","🚫","🛑","🛒","🛠","🛠️","🛡","🛡️","🟠","🟢","🟣","🟥","🟦","🟫","🤍","🤔","🤖","🤝","🤫","🤬","🤯","🤷‍♂️","🥇","🥈","🥉","🥤","🥰","🥳","🦄","🦊","🦋","🧁","🧠","🧡","🧩","🧪","🧬","🧭","🧰","🧹","🧾","🩵","🩶","🩷","🩸","🩹","🩺","🪄","🪐","🪙","🪩","🪪","🪫","🪶","🪷","🪸","🪻","🪼","🪽","🪿","🫀","🫎","🫏","🫐","🫑","🫒","🫓","🫔","🫕","🫖","🫗","🫘","🫙","🫚","🫛","🫠","🫡","🫢","🫣","🫤","🫥","🫧","🫨","🫶"]);

// Keep the sudo emoji catalogue focused on useful, recognizable symbols.
// Colour-only heart and square variants add clutter without adding functionality.
const SIMPLIFIED_EMOJI_EXCLUSIONS = new Set([
  "🧡", "💛", "💚", "💙", "💜", "🖤", "🤍", "🤎", "🩵", "🩶", "🩷",
  "🟥", "🟦", "🟫",
]);

export function listKnownEmojiGlyphs() {
  return [...new Set([...COMMON_EMOJI, ...SOURCE_EMOJI, ...Object.keys(PACK_EMOJI), ...Object.keys(BUILTIN_EMOJI), ...Object.keys(dynamicEmoji)])]
    .filter((glyph) => !SIMPLIFIED_EMOJI_EXCLUSIONS.has(normalizeEmoji(glyph)))
    .sort((a,b)=>a.localeCompare(b));
}

// Build the missing-premium list from emoji actually present in the bot source
// strings, intersected with the familiar/common set. This avoids the old
// hand-maintained 39-item list drifting away from current bot features.
export function listBotCoreEmojiGlyphs() {
  const excluded = SIMPLIFIED_EMOJI_EXCLUSIONS;
  return [...new Set([...SOURCE_EMOJI].map(normalizeEmoji))]
    .filter(glyph => glyph && !excluded.has(glyph) &&
      (COMMON_EMOJI.has(glyph) || COMMON_EMOJI.has(glyph + VS16)))
    .sort((a, b) => a.localeCompare(b));
}

// Database-only mappings, excluding the built-in hard-coded game emoji.
export function getDatabaseCustomEmojiRegistry() {
  return Object.fromEntries(Object.entries(dynamicEmoji).filter(([glyph]) => !disabledEmoji.has(glyph)));
}
