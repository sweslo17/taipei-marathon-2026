// The words and the art kind of each social card. The same words are in the AI prompts in articles/IMAGES.md.
// (The series label and the race line are in card-html.mjs: they are the same on every card.)

/** @type {{ id: string, art: 'course'|'fuel'|'tool', title: string, subtitle: string }[]} */
export const CARDS = [
  { id: '01', art: 'course', title: '賽道篇', subtitle: '42.195 公里逐段攻略與配速' },
  { id: '02', art: 'fuel', title: '補給與應變篇', subtitle: '吃什麼、喝什麼、出狀況怎麼辦' },
  { id: '03', art: 'tool', title: '工具篇', subtitle: '配速計算器、手環與 3D 試跑' },
];

