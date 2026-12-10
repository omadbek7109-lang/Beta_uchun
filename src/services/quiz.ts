/**
 * DAMEO Event — "Savolli shashka" questions.
 * Simple, quick questions (answer in a few seconds): generated arithmetic / sequences / time,
 * plus a hand-written set of easy logic and general-knowledge questions (Uzbek).
 * Every question has exactly 3 options and one right answer.
 * In the main app the server will pick the question and check the answer (the client never gets the answer key).
 */

export interface QuizQuestion {
  id: string;
  q: string;
  options: string[];
  answer: number;
  cat: 'math' | 'seq' | 'time' | 'logic' | 'know';
}

type Rnd = () => number;

/** small seeded PRNG so a game (and the tests) can be replayed */
export function rng(seed: number): Rnd {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const int = (r: Rnd, a: number, b: number) => a + Math.floor(r() * (b - a + 1));
const pick = <T,>(r: Rnd, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];

function shuffle<T>(r: Rnd, xs: T[]): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** right answer + 2 distinct wrong ones, shuffled */
function make(r: Rnd, id: string, cat: QuizQuestion['cat'], q: string, right: string, wrong: string[]): QuizQuestion {
  const ws = [...new Set(wrong.filter((w) => w !== right))].slice(0, 2);
  const options = shuffle(r, [right, ...ws]);
  return { id, q, options, answer: options.indexOf(right), cat };
}

/** two wrong numbers near the right one */
function nearNums(r: Rnd, right: number, spread: number): string[] {
  const out = new Set<number>();
  let guard = 0;
  while (out.size < 2 && guard++ < 50) {
    const d = int(r, 1, spread) * (r() < 0.5 ? -1 : 1);
    const v = right + d;
    if (v !== right && v >= 0) out.add(v);
  }
  if (out.size < 2) out.add(right + spread + 1);
  return [...out].map(String);
}

/* ------------------------------------------------------------ generated */
function genMath(r: Rnd): QuizQuestion {
  const kind = int(r, 0, 3);
  if (kind === 0) {
    const a = int(r, 6, 49);
    const b = int(r, 5, 39);
    return make(r, `m+${a}-${b}`, 'math', `${a} + ${b} = ?`, String(a + b), nearNums(r, a + b, 10));
  }
  if (kind === 1) {
    const a = int(r, 20, 90);
    const b = int(r, 3, a - 5);
    return make(r, `m-${a}-${b}`, 'math', `${a} − ${b} = ?`, String(a - b), nearNums(r, a - b, 10));
  }
  if (kind === 2) {
    const a = int(r, 2, 9);
    const b = int(r, 3, 12);
    return make(r, `mx${a}-${b}`, 'math', `${a} × ${b} = ?`, String(a * b), nearNums(r, a * b, a + 3));
  }
  const b = int(r, 2, 9);
  const c = int(r, 2, 10);
  return make(r, `md${b}-${c}`, 'math', `${b * c} : ${b} = ?`, String(c), nearNums(r, c, 3));
}

function genSeq(r: Rnd): QuizQuestion {
  const kind = int(r, 0, 2);
  let xs: number[];
  if (kind === 0) {
    const s = int(r, 1, 20);
    const d = int(r, 2, 9);
    xs = [0, 1, 2, 3, 4].map((i) => s + i * d);
  } else if (kind === 1) {
    const s = int(r, 1, 5);
    xs = [0, 1, 2, 3, 4].map((i) => s * 2 ** i);
  } else {
    const s = int(r, 30, 80);
    const d = int(r, 2, 7);
    xs = [0, 1, 2, 3, 4].map((i) => s - i * d);
  }
  const right = xs[4];
  return make(r, `s${xs.join(',')}`, 'seq', `Keyingi son qaysi?  ${xs.slice(0, 4).join(', ')}, …`, String(right), nearNums(r, right, 4));
}

const DAYS = ['dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba', 'yakshanba'];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function genTime(r: Rnd): QuizQuestion {
  if (r() < 0.5) {
    const d = int(r, 0, 6);
    const k = int(r, 2, 5);
    const right = DAYS[(d + k) % 7];
    const wrong = [DAYS[(d + k + 1) % 7], DAYS[(d + k + 6) % 7]];
    return make(r, `d${d}-${k}`, 'time', `Bugun ${DAYS[d]}. ${k} kundan keyin qaysi kun?`, cap(right), wrong.map(cap));
  }
  const h = int(r, 1, 9);
  const add = pick(r, [30, 90, 120, 150] as const);
  const tot = h * 60 + add;
  const fmt = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  const addTxt = add === 30 ? '30 daqiqa' : add === 90 ? '1 soat 30 daqiqa' : add === 120 ? '2 soat' : '2 soat 30 daqiqa';
  return make(r, `t${h}-${add}`, 'time', `Soat ${h}:00. ${addTxt}dan keyin soat necha bo'ladi?`, fmt(tot), [fmt(tot + 30), fmt(tot - 30)]);
}

/* ------------------------------------------------------------ hand-written (easy, unambiguous) */
// [question, right, wrong1, wrong2]
const FIXED: Array<[string, string, string, string, QuizQuestion['cat']]> = [
  ['Haftada necha kun bor?', '7', '5', '6', 'know'],
  ['Bir yilda necha oy bor?', '12', '10', '11', 'know'],
  ['1 soatda necha daqiqa bor?', '60', '100', '30', 'know'],
  ['1 sutkada necha soat bor?', '24', '12', '20', 'know'],
  ['Shashka taxtasida nechta katak bor?', '64', '48', '100', 'know'],
  ['Shashkada har bir o\'yinchining boshida nechta donasi bo\'ladi?', '12', '10', '16', 'know'],
  ['Shashkada dona oxirgi qatorga yetsa nima bo\'ladi?', 'Damka bo\'ladi', 'O\'yindan chiqadi', 'Orqaga qaytadi', 'know'],
  ['O\'zbekiston poytaxti qaysi shahar?', 'Toshkent', 'Samarqand', 'Buxoro', 'know'],
  ['Navro\'z qaysi kuni nishonlanadi?', '21-mart', '1-yanvar', '9-may', 'know'],
  ['O\'zbekiston Mustaqillik kuni qachon?', '1-sentabr', '8-dekabr', '21-mart', 'know'],
  ['"Xamsa" asarining muallifi kim?', 'Alisher Navoiy', 'Bobur', 'Abdulla Qodiriy', 'know'],
  ['"O\'tkan kunlar" romanini kim yozgan?', 'Abdulla Qodiriy', 'Alisher Navoiy', 'Cho\'lpon', 'know'],
  ['"Boburnoma" kimning asari?', 'Zahiriddin Muhammad Bobur', 'Amir Temur', 'Ulug\'bek', 'know'],
  ['Samarqanddagi mashhur rasadxonani kim qurdirgan?', 'Mirzo Ulug\'bek', 'Amir Temur', 'Bobur', 'know'],
  ['Kamalakda nechta rang bor?', '7', '5', '9', 'know'],
  ['Suv necha gradusda muzlaydi (°C)?', '0', '10', '-10', 'know'],
  ['Suv necha gradusda qaynaydi (°C)?', '100', '50', '200', 'know'],
  ['Yerning tabiiy yo\'ldoshi nima?', 'Oy', 'Mars', 'Quyosh', 'know'],
  ['Qaysi sayyora "Qizil sayyora" deb ataladi?', 'Mars', 'Venera', 'Yupiter', 'know'],
  ['Quyosh sistemasidagi eng katta sayyora qaysi?', 'Yupiter', 'Yer', 'Mars', 'know'],
  ['Quyosh qaysi tomondan chiqadi?', 'Sharqdan', 'G\'arbdan', 'Shimoldan', 'know'],
  ['Dunyodagi eng katta okean qaysi?', 'Tinch okeani', 'Atlantika okeani', 'Hind okeani', 'know'],
  ['Dunyodagi eng baland cho\'qqi qaysi?', 'Everest', 'Elbrus', 'Kilimanjaro', 'know'],
  ['Qaysi hayvon eng tez yuguradi?', 'Gepard', 'Ot', 'Fil', 'know'],
  ['Qaysi biri sut emizuvchi?', 'Delfin', 'Akula', 'Timsoh', 'know'],
  ['Asalarilar nima tayyorlaydi?', 'Asal', 'Sut', 'Ipak', 'know'],
  ['Ipakni qaysi jonzot beradi?', 'Ipak qurti', 'Asalari', 'O\'rgimchak', 'know'],
  ['Pingvinlar asosan qayerda yashaydi?', 'Antarktidada', 'Saharada', 'Amazonda', 'know'],
  ['Qaysi oy eng qisqa?', 'Fevral', 'Aprel', 'Noyabr', 'know'],
  ['Uchburchakning nechta burchagi bor?', '3', '4', '5', 'know'],
  ['Kvadratning nechta tomoni bor?', '4', '3', '6', 'know'],
  ['Oltiburchakning nechta tomoni bor?', '6', '5', '8', 'know'],
  ['Inson tanasidagi eng katta a\'zo qaysi?', 'Teri', 'Yurak', 'O\'pka', 'know'],
  ['O\'simliklar qaysi gazni yutadi?', 'Karbonat angidrid', 'Kislorod', 'Azot', 'know'],
  ['Futbol jamoasida maydonda nechta o\'yinchi bo\'ladi?', '11', '9', '7', 'know'],
  ['Olimpiya halqalari nechta?', '5', '4', '6', 'know'],
  ['Shaxmat taxtasi necha qatordan iborat?', '8', '10', '6', 'know'],
  ['Qaysi rang svetoforda "to\'xta" degani?', 'Qizil', 'Yashil', 'Sariq', 'know'],
  ['Amudaryo bilan qaysi daryo Orol dengiziga quyiladi?', 'Sirdaryo', 'Zarafshon', 'Volga', 'know'],
  ['Registon maydoni qaysi shaharda?', 'Samarqandda', 'Xivada', 'Namanganda', 'know'],
  ['Ichan qal\'a qaysi shaharda?', 'Xivada', 'Toshkentda', 'Andijonda', 'know'],
  ['1 metrda necha santimetr bor?', '100', '10', '1000', 'know'],
  ['1 kilogrammda necha gramm bor?', '1000', '100', '500', 'know'],
  ['Yil fasllari nechta?', '4', '3', '12', 'know'],
  ['Qishdan keyin qaysi fasl keladi?', 'Bahor', 'Kuz', 'Yoz', 'know'],
  // logic / trick (easy)
  ['5 ta olmadan 2 tasini olsangiz, sizda nechta olma bo\'ladi?', '2', '3', '5', 'logic'],
  ['Qaysi biri og\'irroq: 1 kg paxta yoki 1 kg temir?', 'Teng', 'Temir', 'Paxta', 'logic'],
  ['Nechta oyda 28 kun bor?', 'Hammasida (12)', 'Faqat fevralda (1)', '2 tasida', 'logic'],
  ['Elektr poyezd sharqqa ketyapti. Tutuni qayoqqa ketadi?', 'Tutuni yo\'q', 'G\'arbga', 'Sharqqa', 'logic'],
  ['Musobaqada ikkinchi o\'rindagini quvib o\'tdingiz. Endi nechanchi o\'rindasiz?', 'Ikkinchi', 'Birinchi', 'Uchinchi', 'logic'],
  ['Otamning o\'g\'li, lekin akam ham, ukam ham emas. Bu kim?', 'O\'zim', 'Amakim', 'Bobom', 'logic'],
  ['Xonada 4 burchak bor, har burchakda 1 mushuk, har mushuk qarshisida 3 mushuk. Jami nechta mushuk?', '4', '12', '16', 'logic'],
  ['10 ta shamdan 3 tasi o\'chdi. Oxirida nechta sham qoladi (yonib bitmagan)?', '3', '7', '10', 'logic'],
  ['Qaysi so\'z boshqalariga mos kelmaydi?', 'Mushuk', 'Olma', 'Nok', 'logic'],
  ['Qaysi son boshqalariga mos kelmaydi?', '9', '2', '4', 'logic'],
  ['Agar bugun juma bo\'lsa, kecha qaysi kun edi?', 'Payshanba', 'Shanba', 'Chorshanba', 'logic'],
  ['Agar ertaga yakshanba bo\'lsa, bugun qaysi kun?', 'Shanba', 'Dushanba', 'Juma', 'logic'],
  ['Bir qo\'lda 5 ta barmoq. 10 ta qo\'lda nechta barmoq?', '50', '100', '10', 'logic'],
  ['Yarimta olmaning yarmi qancha bo\'ladi?', 'Chorak olma', 'Yarim olma', 'Butun olma', 'logic'],
  ['Qaysi hayvon tuxum qo\'yadi?', 'Tovuq', 'Sigir', 'Ot', 'logic'],
  ['Qaysi biri suyuqlik?', 'Suv', 'Muz', 'Bug\'', 'logic'],
];

const fixedQ = (r: Rnd, i: number): QuizQuestion => {
  const [q, right, w1, w2, cat] = FIXED[i];
  return make(r, `f${i}`, cat, q, right, [w1, w2]);
};

export const FIXED_COUNT = FIXED.length;

/**
 * A run of questions for one game: no question repeats inside a game,
 * hand-written ones mixed with generated ones (about 1 in 2).
 */
export function questionDeck(seed: number) {
  const r = rng(seed);
  const order = shuffle(r, FIXED.map((_, i) => i));
  let fi = 0;
  const used = new Set<string>();
  return (): QuizQuestion => {
    for (let guard = 0; guard < 30; guard++) {
      let q: QuizQuestion;
      const roll = r();
      if (roll < 0.5 && fi < order.length) q = fixedQ(r, order[fi++]);
      else if (roll < 0.72) q = genMath(r);
      else if (roll < 0.88) q = genSeq(r);
      else q = genTime(r);
      if (!used.has(q.id)) {
        used.add(q.id);
        return q;
      }
    }
    return genMath(r);
  };
}

/* ------------------------------------------------------------ the bot's answer */
export interface BotAnswer {
  /** after how many ms the bot answers */
  ms: number;
  /** index of the option it picks */
  pick: number;
}

/** easy bots answer slower and miss more; never instantly */
export function botAnswer(q: QuizQuestion, level: 'easy' | 'medium' | 'hard', r: Rnd = Math.random): BotAnswer {
  const acc = level === 'easy' ? 0.55 : level === 'medium' ? 0.7 : 0.85;
  const [lo, hi] = level === 'easy' ? [3200, 7500] : level === 'medium' ? [2400, 6200] : [1700, 4800];
  const hardQ = q.cat === 'logic' ? 900 : q.cat === 'seq' ? 600 : 0;
  const ms = Math.round(lo + r() * (hi - lo) + hardQ);
  const right = r() < acc;
  const wrongs = [0, 1, 2].filter((i) => i !== q.answer);
  return { ms, pick: right ? q.answer : wrongs[Math.floor(r() * wrongs.length)] };
}
