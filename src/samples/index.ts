import type { Lang } from '../books/lang';

/** Two short books written for Panna, so there is something to hear before adding your own. */
export const SAMPLES: Record<'en' | 'hi', { title: string; author: string; lang: Lang; chapters: { title: string; paras: string[] }[] }> = {
  en: {
    title: 'The Brass Lamp', author: 'A Panna sample', lang: 'en-IN',
    chapters: [
      { title: 'Chapter 1: The Trunk', paras: [
        'Meera found the lamp on the last day of the holidays. It lay at the bottom of her grandmother’s trunk, under a red shawl that smelled of camphor. It was made of brass, no taller than her hand, and it had turned almost black.',
        'She rubbed it with the corner of her sleeve. A thin line of gold appeared. “Leave it,” said her brother Kabir from the door. “It is only junk. Papa is selling everything in that trunk on Monday.”',
        'Meera did not answer. On the base of the lamp, someone had scratched three small words with a needle. She held it to the window and read them slowly. “For dark evenings.”',
        'That night she asked her father to let her keep it. He turned the lamp over in his hands for a long time. “Your grandmother studied by this,” he said at last. “There was no electricity in the village then.” He gave it back to her.',
      ] },
      { title: 'Chapter 2: The Storm', paras: [
        'In August the rains came harder than anyone remembered. On the third evening the lights went out across the whole town. The streets were as black as a well.',
        'Kabir had an examination in the morning. He sat at the table with his books shut and his head in his hands. The shops were closed, and the torch had lasted only an hour.',
        'Meera went to her shelf and took down the lamp. She filled it with mustard oil from the kitchen and rolled a wick out of cotton, the way her father showed her. The flame was small, but it was steady.',
        'She put it beside Kabir’s books without a word. He looked at it, and then at her. The good weather of childhood is ephemeral, their grandmother used to say, but a kindness stays lit. He opened his book and began to read.',
      ] },
      { title: 'Chapter 3: Three Small Words', paras: [
        'The lights came back two days later. Kabir passed his examination. He did not say anything about the lamp, but on Sunday Meera found him polishing it with tamarind and ash until it shone like a coin.',
        'Under the three small words, there was now a fourth line, scratched with the same kind of needle. Meera held it to the window. “And for whoever needs it next.”',
        'They keep the lamp on the shelf by the front door now. Twice it has gone to the neighbours and twice it has come home, a little fuller of oil than when it left.',
      ] },
    ],
  },
  hi: {
    title: 'पौधों की रसोई', author: 'पन्ना का नमूना', lang: 'hi-IN',
    chapters: [
      { title: 'पाठ 1: पत्ती में क्या पकता है?', paras: [
        'हम भूख लगने पर खाना खाते हैं। पर पौधे न बाज़ार जाते हैं, न चूल्हा जलाते हैं। फिर भी वे बढ़ते हैं, फूलते हैं और फल देते हैं। उनका खाना आता कहाँ से है?',
        'पौधे अपना खाना ख़ुद बनाते हैं। उनकी रसोई हरी पत्तियों में होती है। इस काम के लिए उन्हें तीन चीज़ें चाहिए: धूप, पानी और हवा में मिली कार्बन डाइऑक्साइड।',
        'धूप की मदद से खाना बनाने की इस क्रिया को प्रकाश संश्लेषण कहते हैं। प्रकाश का अर्थ है रोशनी, और संश्लेषण का अर्थ है जोड़कर बनाना।',
      ] },
      { title: 'पाठ 2: हरा रंग क्यों?', paras: [
        'पत्तियों में एक हरा पदार्थ होता है, जिसे क्लोरोफ़िल कहते हैं। यही धूप को पकड़ता है। अगर क्लोरोफ़िल न हो, तो पत्ती धूप में रहकर भी खाना नहीं बना सकती।',
        'जड़ें मिट्टी से पानी खींचती हैं। पतली नलियाँ उस पानी को तने से होते हुए पत्तियों तक पहुँचाती हैं। पत्ती के नीचे छोटे-छोटे छेद होते हैं, जिन्हें रंध्र कहते हैं। हवा इन्हीं से अंदर आती है।',
        'खाना बनाते समय पौधे ऑक्सीजन छोड़ते हैं। वही ऑक्सीजन हम साँस में लेते हैं। इसलिए जहाँ पेड़ अधिक होते हैं, वहाँ की हवा ताज़ी लगती है।',
      ] },
      { title: 'पाठ 3: रात की बात', paras: [
        'रात में धूप नहीं होती, इसलिए पौधे खाना नहीं बनाते। पर वे साँस लेते रहते हैं, ठीक हमारी तरह। दिन में बचाकर रखा खाना रात में उनके काम आता है।',
        'यह बचा हुआ खाना कई जगह जमा होता है। आलू में वह ज़मीन के नीचे रहता है, गन्ने में तने के अंदर, और आम में फल के भीतर। जब हम इन्हें खाते हैं, तो असल में पौधे की बचत खाते हैं।',
      ] },
    ],
  },
};
