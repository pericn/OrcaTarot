/* ---------- 牌组（马赛 78 张，罗马数字编号） ---------- */
/* 马赛传统记法：愚者无数字，VIII 正义、VIIII 隐者、XI 力量、XIIII 节制、XVIIII 太阳 */
const MAJOR_NUM=['0','I','II','III','IIII','V','VI','VII','VIII','VIIII','X','XI','XII',
                 'XIII','XIIII','XV','XVI','XVII','XVIII','XVIIII','XX','XXI'];
const MAJORS=['愚者','魔术师','女祭司','皇后','皇帝','教皇','恋人','战车','正义','隐者',
              '命运之轮','力量','吊人','死亡','节制','恶魔','高塔','星星','月亮','太阳','审判','世界'];
const SUITS={coin:'钱币',cup:'圣杯',sword:'宝剑',wand:'权杖'};
const RANKS={'01':'一','02':'二','03':'三','04':'四','05':'五','06':'六',
             '07':'七','08':'八','09':'九','10':'十','page':'侍从','knight':'骑士','queen':'皇后','king':'国王'};
const PIP_NUM={'01':'I','02':'II','03':'III','04':'IIII','05':'V','06':'VI',
               '07':'VII','08':'VIII','09':'VIIII','10':'X'};
const DECK=MAJORS.map((cn,i)=>({
  key:'M'+String(i).padStart(2,'0'),
  cn:i===0?'愚者':(i===13?'XIII':MAJOR_NUM[i]+' · '+cn),  // 愚者不标数字；13 号死亡牌只留编号
  num:i, major:true
}));
Object.keys(SUITS).forEach(s=>{
  Object.keys(RANKS).forEach(r=>{
    const pip=parseInt(r,10);
    const cn=pip?(PIP_NUM[r]+' · '+SUITS[s]):(SUITS[s]+' '+RANKS[r]);  // 数字牌罗马编号，宫廷牌无编号
    DECK.push({key:s+'_'+r,cn,num:pip||null,major:false,suit:s});
  });
});
const BIRTHDAY_POSITIONS=['年','月','日','业力','流年'];
const SEASONS_SLOTS=[
  {key:'center',position:'核心',short:'核',area:'center',pool:'major',hint:'核心 · 大阿尔卡纳'},
  {key:'cup',position:'圣杯·水',short:'水',area:'tl',pool:'cup',hint:'圣杯·水'},
  {key:'coin',position:'金币·土',short:'土',area:'bl',pool:'coin',hint:'金币·土'},
  {key:'wand',position:'权杖·火',short:'火',area:'br',pool:'wand',hint:'权杖·火'},
  {key:'sword',position:'宝剑·风',short:'风',area:'tr',pool:'sword',hint:'宝剑·风'}
];
const YEAR_POSITIONS=Array.from({length:12},(_,i)=>(i+1)+'月');
const YEAR_HOUSE_POSITIONS=Array.from({length:12},(_,i)=>(i+1)+'宫');
function circleCoords(angleFor){return Array.from({length:12},(_,i)=>{const rad=angleFor(i)*Math.PI/180;return {ux:Number(Math.cos(rad).toFixed(4)),uy:Number(Math.sin(rad).toFixed(4))};});}
const YEAR_MODES={
  clock:{positions:YEAR_POSITIONS,promptSub:'点按月位翻牌',coords:circleCoords(i=>(i+1)*30-90)},
  houses:{positions:YEAR_HOUSE_POSITIONS,promptSub:'点按宫位翻牌',coords:circleCoords(i=>180-i*30)}
};
function yearModeKey(mode){return mode==='houses'?'houses':'clock';}
function toDigit(n){while(n>9)n=dsum(n);return n;}
const dsum=n=>String(n).split('').reduce((a,c)=>a+ +c,0);
function toMajor(n){while(n>21)n=dsum(n);return DECK[n];}   // <=21 分界，超过则各位再相加


export { DECK, MAJOR_NUM, BIRTHDAY_POSITIONS, SEASONS_SLOTS, YEAR_POSITIONS, YEAR_HOUSE_POSITIONS, YEAR_MODES, yearModeKey, dsum, toMajor, toDigit };
