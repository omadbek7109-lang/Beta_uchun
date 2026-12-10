/**
 * "Kim ko'proq biladi?" — question prompts about the ASKER (the asker knows the answer and judges it).
 * Nothing here has an answer key on purpose.
 */
export type TriviaCat = 'couple' | 'friends' | 'family' | 'fun';

export const TRIVIA: Record<TriviaCat, string[]> = {
  couple: [
    'Birinchi marta qayerda uchrashganmiz?',
    'Birinchi bo\'lib kim kimga yozgan?',
    'Mening eng sevimli taomim nima?',
    'Mening sevimli gulim qaysi?',
    'Birinchi birga ko\'rgan filmimiz qaysi?',
    'Men qaysi rangni eng yaxshi ko\'raman?',
    'Mening tug\'ilgan kunim qachon?',
    'Men eng ko\'p qaysi qo\'shiqni tinglayman?',
    'Birga borgan eng yoqimli joyimiz qayer?',
    'Menga birinchi bergan sovg\'ang nima edi?',
    'Men nimadan eng ko\'p qo\'rqaman?',
    'Mening orzuimdagi sayohat qayerga?',
    'Men qaysi ichimlikni yaxshi ko\'raman: choy yoki qahva?',
    'Kayfiyatim yo\'q bo\'lsa, meni nima xursand qiladi?',
    'Mening eng sevimli fasl qaysi?',
    'Men qaysi shirinlikni yaxshi ko\'raman?',
    'Birinchi uchrashuvimizda men nima kiygan edim?',
    'Men eng ko\'p qaysi so\'zni takrorlayman?',
    'Mening sevimli kino yoki serialim qaysi?',
    'Bizning "maxsus" sanamiz qaysi kun?',
  ],
  friends: [
    'Qachon va qayerda tanishganmiz?',
    'Mening eng kulgili odatim nima?',
    'Men qaysi futbol jamoasiga muxlislik qilaman?',
    'Mening sevimli o\'yinim qaysi?',
    'Birga qilgan eng esda qolarli ishimiz nima?',
    'Men qaysi fanni maktabda yaxshi ko\'rardim?',
    'Mening laqabim nima edi?',
    'Men eng ko\'p qaysi ilovada o\'tiraman?',
    'Mening sevimli fast-fudim nima?',
    'Men qaysi kasbni orzu qilaman?',
    'Mening telefonim qaysi rusumda?',
    'Men eng ko\'p qaysi qo\'shiqchini tinglayman?',
    'Birga eng ko\'p qayerga borganmiz?',
    'Men eng ko\'p nimadan jahlim chiqadi?',
    'Men odatda soat nechada uyg\'onaman?',
    'Mening eng yaxshi ko\'rgan hayvonim qaysi?',
    'Men qaysi shaharga ko\'chib o\'tmoqchiman?',
    'Mening sevimli mashinam qaysi?',
    'Men qaysi sport bilan shug\'ullanaman (yoki shug\'ullanganman)?',
    'Men eng ko\'p kimga o\'xshashni xohlayman?',
  ],
  family: [
    'Men nechanchi sinfda a\'lochi bo\'lganman?',
    'Bolaligimda eng yaxshi ko\'rgan o\'yinchog\'im nima edi?',
    'Mening birinchi so\'zim nima bo\'lgan?',
    'Oilamizda eng sevimli bayram qaysi?',
    'Men qaysi ovqatni pishira olaman?',
    'Bolaligimda kim bo\'lishni orzu qilardim?',
    'Mening sevimli oilaviy xotiram qaysi?',
    'Men oilada kimga ko\'proq o\'xshayman?',
    'Men qaysi uy ishini yoqtirmayman?',
    'Mening birinchi o\'qituvchimning ismi nima?',
    'Men bolaligimda qaysi multfilmni ko\'rardim?',
    'Oilamiz birga borgan eng uzoq joy qayer?',
    'Men qaysi mevani yaxshi ko\'raman?',
    'Men qaysi yonboshda uxlashni yoqtiraman: o\'ng yoki chap?',
    'Men qaysi faslda tug\'ilganman?',
    'Men birinchi marta velosiped minishni kimdan o\'rganganman?',
    'Bolaligimda eng ko\'p qayerda o\'ynardim?',
    'Mening sevimli choy piyolam qaysi rangda?',
    'Men qaysi so\'zni noto\'g\'ri talaffuz qilaman?',
    'Mening eng yaxshi ko\'radigan qarindoshim kim?',
  ],
  fun: [
    'Agar men hayvon bo\'lsam, qaysi hayvon bo\'lardim?',
    'Men qaysi supergeroy bo\'lishni xohlardim?',
    'Agar men lotereyada yutsam, birinchi nima olaman?',
    'Men qaysi taomni hech qachon yemayman?',
    'Mening yashirin iste\'dodim nima?',
    'Men 1 kun ko\'rinmas bo\'lsam, nima qilardim?',
    'Men qaysi multfilm qahramoniga o\'xshayman?',
    'Agar orolda qolsam, qaysi 1 narsani olardim?',
    'Men eng ko\'p qaysi emojini ishlataman?',
    'Men qaysi davrda yashashni xohlardim?',
    'Mening eng g\'alati odatim nima?',
    'Men qaysi tilni o\'rganmoqchiman?',
    'Men kechqurun eng ko\'p nima qilaman?',
    'Agar men taom bo\'lsam, qaysi taom bo\'lardim?',
    'Men qaysi mashhur odam bilan uchrashmoqchiman?',
    'Mening eng kulgili tushim nima haqida edi?',
    'Men qaysi ishni hech qachon qilmayman?',
    'Men muzqaymoqning qaysi ta\'mini tanlayman?',
    'Men qaysi o\'yinda doim yutaman?',
    'Men eng ko\'p nimaga pul sarflayman?',
  ],
};

export const TRIVIA_CATS: TriviaCat[] = ['couple', 'friends', 'family', 'fun'];

/** a shuffled run of prompts for one game (no repeats until the list runs out) */
export function triviaDeck(cats: TriviaCat[], rnd: () => number = Math.random) {
  const pool = cats.flatMap((c) => TRIVIA[c]);
  let order: string[] = [];
  return (): string => {
    if (!order.length) {
      order = pool.slice();
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
    }
    return order.pop() as string;
  };
}
