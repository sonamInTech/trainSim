// Short service names spoken after the number. Keep route details on the display.
// Each known number has one continuous voice take per language.
const services = new Map();
for (const [numbers, en, hi] of [
  ["12314 12313","Sealdah Rajdhani Express","सियालदह राजधानी एक्सप्रेस"],
  ["12302 12305 12301","Howrah Rajdhani Express","हावड़ा राजधानी एक्सप्रेस"],
  ["12310 12951 12952 22824","Tejas Rajdhani Express","तेजस राजधानी एक्सप्रेस"],
  ["22347 20901 22228 26401 26402 22439 22440 22426 20607 20665 20631 22488 22487 20978 20977 22226 22225 22230 22229 22436 22435 22302 22301","Vande Bharat Express","वंदे भारत एक्सप्रेस"],
  ["12273 12267 22209 12263 12286","Duronto Express","दुरंतो एक्सप्रेस"],
  ["82901 22119 22120 22539 22540","Tejas Express","तेजस एक्सप्रेस"],
  ["12009 12005 12006 12013 12007 12014 12015 12016 12011 12012","Shatabdi Express","शताब्दी एक्सप्रेस"],
  ["12953 12954","August Kranti Rajdhani Express","अगस्त क्रांति राजधानी एक्सप्रेस"],
  ["22221 12424 12426 12434 12438 22692 20840 22222 12425","Rajdhani Express","राजधानी एक्सप्रेस"],
  ["15636","Dwarka Express","द्वारका एक्सप्रेस"],
  ["15668","Gandhidham Express","गांधीधाम एक्सप्रेस"],
  ["12505","North East Express","नॉर्थ ईस्ट एक्सप्रेस"],
  ["12622","Tamil Nadu Express","तमिलनाडु एक्सप्रेस"],
  ["20806","Andhra Pradesh Express","आंध्र प्रदेश एक्सप्रेस"],
  ["22353 12236 22466 22465","Humsafar Express","हमसफ़र एक्सप्रेस"],
  ["12004","Swarna Shatabdi Express","स्वर्ण शताब्दी एक्सप्रेस"],
  ["12677 12460 12459 12128 12127","Intercity Express","इंटरसिटी एक्सप्रेस"],
  ["12124 12123","Deccan Queen","डेक्कन क्वीन"],
  ["63234 64552 64551 63233 63236 63235","MEMU Passenger","मेमू पैसेंजर"],
  ["52455 52456","Himalayan Queen","हिमालयन क्वीन"],
  ["12446","Uttar Sampark Kranti Express","उत्तर संपर्क क्रांति एक्सप्रेस"],
  ["12925 12926","Paschim Express","पश्चिम एक्सप्रेस"],
  ["90001","fast local","फास्ट लोकल"],
  ["12904 12903","Golden Temple Mail","गोल्डन टेंपल मेल"],
  ["52457 52458 54614 54613 59809 59810 51318 51317 50104 50103 50108 50107","passenger train","पैसेंजर गाड़ी"],
  ["12054 12053","Jan Shatabdi Express","जन शताब्दी एक्सप्रेस"],
  ["74631 74632 72453 72454","DEMU passenger","डेमू पैसेंजर"],
  ["12958 12957","Swarna Jayanti Rajdhani Express","स्वर्ण जयंती राजधानी एक्सप्रेस"],
  ["19708 19707","Aravali Express","अरावली एक्सप्रेस"],
  ["12988 12987","Superfast Express","सुपरफास्ट एक्सप्रेस"],
  ["11008 11007","Deccan Express","डेक्कन एक्सप्रेस"],
  ["12126 12125","Pragati Express","प्रगति एक्सप्रेस"],
  ["10104 10103","Mandovi Express","मांडवी एक्सप्रेस"],
  ["10112 10111","Konkan Kanya Express","कोंकण कन्या एक्सप्रेस"],
  ["52451 52452","Shivalik Deluxe Express","शिवालिक डीलक्स एक्सप्रेस"],
  ["12418 12417","Prayagraj Express","प्रयागराज एक्सप्रेस"],
]) {
  for (const number of numbers.split(' ')) services.set(number, { key: number, en, hi });
}

const formations = [
  [/container|CONCOR/i, 'container', 'Container train', 'कंटेनर मालगाड़ी'],
  [/coal|BOXN/i, 'coal', 'Coal train', 'कोयले की मालगाड़ी'],
  [/goods|freight/i, 'freight', 'Goods train', 'मालगाड़ी'],
  [/bullet|B28/i, 'vb', 'Bullet Train', 'बुलेट ट्रेन'],
  [/vande bharat/i, 'vb', 'Vande Bharat Express', 'वंदे भारत एक्सप्रेस'],
  [/rajdhani/i, 'rajdhani', 'Rajdhani Express', 'राजधानी एक्सप्रेस'],
  [/shatabdi/i, 'shatabdi', 'Shatabdi Express', 'शताब्दी एक्सप्रेस'],
  [/duronto/i, 'duronto', 'Duronto Express', 'दुरंतो एक्सप्रेस'],
  [/garib rath/i, 'garibrath', 'Garib Rath Express', 'गरीब रथ एक्सप्रेस'],
  [/tejas/i, 'tejas', 'Tejas Express', 'तेजस एक्सप्रेस'],
  [/humsafar/i, 'humsafar', 'Humsafar Express', 'हमसफ़र एक्सप्रेस'],
  [/memu/i, 'memu', 'MEMU Passenger', 'मेमू पैसेंजर'],
  [/demu/i, 'demu', 'DEMU Passenger', 'डेमू पैसेंजर'],
  [/local/i, 'local', 'Local train', 'लोकल गाड़ी'],
  [/mail|express/i, 'mail', 'Express train', 'एक्सप्रेस गाड़ी'],
];

export function serviceVoice({ number = '', name = '', category = '' }) {
  const digits = String(number).replace(/^WR-/, '');
  if (services.has(digits)) return { ...services.get(digits), digits };
  const [, key, en, hi] = formations.find(([match]) => match.test(name + ' ' + category))
    || [null, 'special', 'Special train', 'विशेष गाड़ी'];
  const freight = ['freight', 'coal', 'container'].includes(key);
  if (!freight && /^\d+$/.test(digits)) return { key: null, digits, en: name || en, hi };
  return { key, en, hi, freight };
}
