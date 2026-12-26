/* Journey Garden: visual progress and reversible, schedule-aware dormancy. */
'use strict';
const gardenSeasonNames=['冬季','春季','夏季','秋季'];
const gardenSpecies=[["sunflower","向日葵","🌻",2,0,"花境","flower"],["bamboo","竹子","🎋",-1,0,"树境","tree"],["cactus","仙人掌","🌵",-1,0,"森境","herb"],["tulip","郁金香","🌷",1,0,"花境","flower"],["oak","橡树","🌳",3,0,"树境","tree"],["lotus","莲花","🪷",2,0,"水境","waterplant"],["cherry","樱花","🌸",1,0,"花境","flower"],["daisy","雏菊","🌼",1,0,"花境","flower"],["lavender","薰衣草","🪻",2,0,"花境","flower"],["maple","枫树","🍁",3,0,"树境","tree"],["chrysanthemum","菊花","💮",3,0,"花境","flower"],["plum","梅花","🏵️",0,0,"花境","flower"],["camellia","山茶花","🌺",0,0,"花境","flower"],["snowdrop","雪滴花","🤍",0,0,"花境","flower"],["pine","松树","🌲",-1,0,"树境","tree"],["fern","蕨类","🌿",-1,0,"森境","herb"],["ivy","常春藤","🍃",-1,0,"森境","herb"],["rose","玫瑰","🌹",-2,3,"花境","flower"],["shamrock","三叶草","☘️",-2,2,"森境","herb"],["clover","幸运四叶草","🍀",-2,3,"森境","herb"],["redmushroom","红帽蘑菇","🍄",-2,3,"森境","fungus"],["brownmushroom","森林菌菇","🍄‍🟫",-2,3,"森境","fungus"],["coconut","椰子树","🌴",-2,4,"树境","tree"],["wheat","黄金麦穗","🌾",-2,3,"森境","herb"],["winterfir","冬日杉树","🎄",-2,5,"树境","tree"],["strawberry","草莓","🍓",-2,3,"果境","fruit"],["blueberry","蓝莓","🫐",-2,4,"果境","fruit"],["grape","葡萄","🍇",-2,4,"果境","fruit"],["peach","桃树","🍑",-2,5,"果境","fruit"],["apple","苹果树","🍎",-2,5,"果境","fruit"],["cherryfruit","樱桃树","🍒",-2,5,"果境","fruit"],["lemon","柠檬树","🍋",-2,4,"果境","fruit"],["orange","橘子树","🍊",-2,4,"果境","fruit"],["pear","梨树","🍐",-2,5,"果境","fruit"],["coral","珊瑚","🪸",-2,6,"水境","marine"],["pearl","珍珠贝","🐚",-2,4,"水境","marine"],["jellyfish","水母","🪼",-2,5,"水境","marine"],["dove","和平鸽","🕊️",-2,4,"灵境","bird"],["dodo","渡渡鸟","🦤",-2,6,"灵境","bird"],["eagle","苍鹰","🦅",-2,8,"灵境","bird"],["peacock","孔雀","🦚",-2,10,"灵境","bird"],["swan","白天鹅","🦢",-2,8,"灵境","bird"],["flamingo","火烈鸟","🦩",-2,6,"灵境","bird"],["phoenix","不死鸟","🐦‍🔥",-2,15,"幻境","fantasy"],["unicorn","独角兽","🦄",-2,15,"幻境","fantasy"],["sunspirit","太阳精灵","🌞",-2,12,"幻境","fantasy"],["snowspirit","雪之精灵","⛄️",-2,8,"幻境","fantasy"],["wingspirit","天翼之灵","🪽",-2,12,"幻境","fantasy"],["crystaltree","水晶树","💎",-2,10,"幻境","fantasy"],["moonflower","月光花","🌙",-2,8,"幻境","fantasy"],["rockspirit","岩石之灵","🪨",-2,8,"幻境","fantasy"],["hydrangea","绣球花","",2,0,"花境","flower"],["lilyofthevalley","铃兰","",1,0,"花境","flower"],["peony","牡丹","",1,0,"花境","flower"],["gardenia","栀子花","",2,0,"花境","flower"],["jasmine","茉莉","",2,0,"花境","flower"],["lily","百合","",2,0,"花境","flower"],["wisteria","紫藤","",1,0,"花境","flower"],["osmanthus","桂花","",3,0,"花境","flower"],["starflower","星辰花","",-2,12,"幻境","fantasy"],["nightlotus","永夜之莲","",-2,15,"幻境","fantasy"],["dewspirit","晨露精灵","",-2,8,"幻境","fantasy"],["icerose","冰晶玫瑰","",-2,12,"幻境","fantasy"],["magnolia","玉兰","",1,0,"花境","flower"],["spiderlily","彼岸花","",3,0,"花境","flower"],["cottonrose","木芙蓉","",3,0,"花境","flower"],["cosmos","波斯菊","",3,0,"花境","flower"],["wintersweet","腊梅","",0,0,"花境","flower"],["narcissus","水仙","",0,0,"花境","flower"],["cyclamen","仙客来","",0,0,"花境","flower"],["christmasrose","圣诞玫瑰","",0,0,"花境","flower"],["snakeplant","虎尾兰","",-1,0,"森境","herb"],["monstera","龟背竹","",-1,0,"森境","herb"],["waterlily","睡莲","",-2,4,"水境","waterplant"],["seahorse","海马","",-2,5,"水境","marine"],["koi","锦鲤","",-2,6,"水境","marine"],["starfish","海星","",-2,4,"水境","marine"],["seaturtle","海龟","",-2,8,"水境","marine"],["kingfisher","翠鸟","",-2,6,"灵境","bird"],["owl","猫头鹰","",-2,7,"灵境","bird"],["hummingbird","蜂鸟","",-2,8,"灵境","bird"],["crane","仙鹤","",-2,10,"灵境","bird"],["auroradeer","极光鹿","",-2,15,"幻境","fantasy"],["starwing","星羽灵鸟","",-2,15,"幻境","fantasy"],["ginkgo","银杏","",-2,5,"树境","tree"],["cathaya","银杉","",-2,8,"树境","tree"],["birch","白桦","",-2,4,"树境","tree"],["willow","垂柳","",-2,5,"树境","tree"],["batflower","黑蝙蝠花","",-2,10,"花境","flower"],["ghostpipe","水晶兰","",-2,10,"森境","herb"],["glowmushroom","荧光蘑菇","",-2,10,"森境","fungus"],["ghostorchid","幽灵兰","",-2,6,"花境","flower"],["nightdevour","噬夜之花","",-2,10,"幻境","fantasy"],["moonshadow","月影蝶","",-2,15,"幻境","fantasy"],["quietstar","栖光之花","",-2,0,"幻境","fantasy"]];
const gardenEchoId="quietstar";
const gardenPoisonCosts=Object.freeze({batflower:3,ghostpipe:3,glowmushroom:3,ghostorchid:3,nightdevour:3,moonshadow:3});
function gardenPoisonCost(id){return Object.hasOwn(gardenPoisonCosts,id)?gardenPoisonCosts[id]:0}
function gardenVisibleSpecies(){return gardenSpecies.filter(r=>r[0]!==gardenEchoId||state.gardenUnlocked.includes(r[0])||state.gardenCollection.includes(r[0]))}
const gardenStages={"flower":[["孕育","花的生命正在静静积蓄力量"],["萌芽","一抹嫩绿悄然出现"],["展叶","叶片开始舒展"],["生长","植株逐渐长成"],["含苞","花蕾正在积蓄绽放的力量"],["盛放","花朵终于迎来绽放"]],"tree":[["孕育","新的生命静候萌发"],["萌芽","嫩芽渐渐探出"],["幼苗","幼小的枝叶慢慢长成"],["扎根","根系逐渐稳固"],["成形","枝干与叶片逐渐丰盈"],["繁茂","树木已呈现繁茂的姿态"]],"herb":[["孕育","微小的生命静候适宜环境"],["萌发","新的生机开始显现"],["初生","幼小的植株渐渐长成"],["舒展","绿色的身姿逐渐展开"],["繁生","植株正在积蓄更多生机"],["成熟","植株已呈现完整形态"]],"fungus":[["孢子","微小孢子静候适宜环境"],["萌发","新的菌丝开始形成"],["菌丝","菌丝缓缓向外延伸"],["原基","幼小子实体逐渐形成"],["生长","菌体逐渐长成"],["成熟","菌菇已呈现完整形态"]],"fruit":[["孕育","新的生命静候萌发"],["萌芽","嫩芽慢慢探出"],["生长","枝叶逐渐长成"],["开花","花朵悄然开放"],["结果","果实正在慢慢长大"],["成熟","果实迎来收获"]],"waterplant":[["孕育","生命在水中静静积蓄力量"],["萌芽","嫩芽逐渐出现"],["初生","幼小植株缓缓生长"],["展叶","叶片渐渐舒展"],["含苞","花苞正在积蓄绽放的力量"],["盛放","花朵终于绽放"]],"marine":[["孕育","微小的生命在水中孕育"],["初生","生命逐渐显现"],["发育","幼小的形态正在发育"],["生长","生命在水中缓缓成长"],["成形","它正接近完整的形态"],["成熟","水中生灵已呈现成熟形态"]],"bird":[["灵卵","安静的卵静候生命苏醒"],["孵化","雏鸟在卵中慢慢发育"],["破壳","幼鸟迎来新的世界"],["育羽","羽毛渐渐丰盈"],["成长","身姿逐渐稳健"],["成熟","鸟儿已呈现成熟的姿态"]],"fantasy":[["微光","一缕神秘的灵光悄然出现"],["聚灵","力量缓缓汇聚"],["初生","新的生命开始苏醒"],["成形","它的轮廓逐渐清晰"],["蜕变","灵力正在孕育最后的变化"],["觉醒","幻想生命终于展现完整形态"]]};
function gardenSpeciesRow(id){return gardenSpecies.find(x=>x[0]===id)||gardenSpecies[0]}
// Local, versioned mature art. Species IDs and legacy emoji remain stable in saves.
const gardenArtAssets={sunflower:'assets/garden/sunflower.svg',bamboo:'assets/garden/bamboo.svg',cactus:'assets/garden/cactus.svg',tulip:'assets/garden/tulip.svg',oak:'assets/garden/oak.svg',lotus:'assets/garden/lotus.svg',cherry:'assets/garden/cherry.svg',daisy:'assets/garden/daisy.svg',lavender:'assets/garden/lavender.svg',maple:'assets/garden/maple.svg',chrysanthemum:'assets/garden/chrysanthemum.svg',plum:'assets/garden/plum.svg',camellia:'assets/garden/camellia.svg',snowdrop:'assets/garden/snowdrop.svg',pine:'assets/garden/pine.svg',fern:'assets/garden/fern.svg',ivy:'assets/garden/ivy.svg',rose:'assets/garden/rose.svg',shamrock:'assets/garden/shamrock.svg',clover:'assets/garden/clover.svg',redmushroom:'assets/garden/redmushroom.svg',brownmushroom:'assets/garden/brownmushroom.svg',coconut:'assets/garden/coconut.svg',wheat:'assets/garden/wheat.svg',winterfir:'assets/garden/winterfir.svg',strawberry:'assets/garden/strawberry.svg',blueberry:'assets/garden/blueberry.svg',grape:'assets/garden/grape.svg',peach:'assets/garden/peach.svg',apple:'assets/garden/apple.svg',cherryfruit:'assets/garden/cherryfruit.svg',lemon:'assets/garden/lemon.svg',orange:'assets/garden/orange.svg',pear:'assets/garden/pear.svg',coral:'assets/garden/coral.svg',pearl:'assets/garden/pearl.svg',jellyfish:'assets/garden/jellyfish.svg',dove:'assets/garden/dove.svg',dodo:'assets/garden/dodo.svg',eagle:'assets/garden/eagle.svg',peacock:'assets/garden/peacock.svg',swan:'assets/garden/swan.svg',flamingo:'assets/garden/flamingo.svg',phoenix:'assets/garden/phoenix.svg',unicorn:'assets/garden/unicorn.svg',sunspirit:'assets/garden/sunspirit.svg',snowspirit:'assets/garden/snowspirit.svg',wingspirit:'assets/garden/wingspirit.svg',crystaltree:'assets/garden/crystaltree.svg',moonflower:'assets/garden/moonflower.svg',rockspirit:'assets/garden/rockspirit.svg',hydrangea:'assets/garden/hydrangea.svg',lilyofthevalley:'assets/garden/lilyofthevalley.svg',peony:'assets/garden/peony.svg',gardenia:'assets/garden/gardenia.svg',jasmine:'assets/garden/jasmine.svg',lily:'assets/garden/lily.svg',wisteria:'assets/garden/wisteria.svg',osmanthus:'assets/garden/osmanthus.svg',starflower:'assets/garden/starflower.svg',nightlotus:'assets/garden/nightlotus.svg',dewspirit:'assets/garden/dewspirit.svg',icerose:'assets/garden/icerose.svg',magnolia:'assets/garden/magnolia.svg',spiderlily:'assets/garden/spiderlily.svg',cottonrose:'assets/garden/cottonrose.svg',cosmos:'assets/garden/cosmos.svg',wintersweet:'assets/garden/wintersweet.svg',narcissus:'assets/garden/narcissus.svg',cyclamen:'assets/garden/cyclamen.svg',christmasrose:'assets/garden/christmasrose.svg',snakeplant:'assets/garden/snakeplant.svg',monstera:'assets/garden/monstera.svg',waterlily:'assets/garden/waterlily.svg',seahorse:'assets/garden/seahorse.svg',koi:'assets/garden/koi.svg',starfish:'assets/garden/starfish.svg',seaturtle:'assets/garden/seaturtle.svg',kingfisher:'assets/garden/kingfisher.svg',owl:'assets/garden/owl.svg',hummingbird:'assets/garden/hummingbird.svg',crane:'assets/garden/crane.svg',auroradeer:'assets/garden/auroradeer.svg',starwing:'assets/garden/starwing.svg',ginkgo:'assets/garden/ginkgo.svg',cathaya:'assets/garden/cathaya.svg',birch:'assets/garden/birch.svg',willow:'assets/garden/willow.svg',batflower:'assets/garden/batflower.svg',ghostpipe:'assets/garden/ghostpipe.svg',glowmushroom:'assets/garden/glowmushroom.svg',ghostorchid:'assets/garden/ghostorchid.svg',nightdevour:'assets/garden/nightdevour.svg',moonshadow:'assets/garden/moonshadow.svg',quietstar:'assets/garden/quietstar.svg'};
function gardenVisual(id){
 const row=gardenSpeciesRow(id),fallback=esc(row[2]||'✦'),asset=Object.prototype.hasOwnProperty.call(gardenArtAssets,row[0])?gardenArtAssets[row[0]]:'';
 if(typeof asset!=='string'||!/^assets\/garden\/[a-z0-9][a-z0-9_-]*\.(svg|webp|png)$/.test(asset))return fallback;
 return '<span class="garden-art" aria-hidden="true"><img src="./'+esc(asset)+'?v='+esc(APP_VERSION)+'" alt="" decoding="async" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><span class="garden-art-fallback" hidden>'+fallback+'</span></span>';
}

const gardenStageAssets=Object.fromEntries(Object.keys(gardenStages).map(kind=>[kind,Array.from({length:5},(_,i)=>'assets/garden/stages/'+kind+'-'+i+'.svg')]));
function gardenStageVisual(id,stage){
 const row=gardenSpeciesRow(id),kind=row[6];
 if(stage===5)return gardenVisual(row[0]);
 if(!Number.isInteger(stage)||stage<0||stage>4)return '✦';
 const path=gardenStageAssets[kind]?.[stage],fallback='✦';
 if(typeof path!=='string'||!/^assets\/garden\/stages\/(?:flower|tree|herb|fungus|fruit|waterplant|marine|bird|fantasy)-[0-4]\.svg$/.test(path))return fallback;
 return '<span class="garden-art garden-stage-art" aria-hidden="true"><img src="./'+esc(path)+'?v='+esc(APP_VERSION)+'" alt="" decoding="async" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><span class="garden-art-fallback" hidden>'+fallback+'</span></span>';
}
function gardenSeedSeason(i=cycleInfo().i){return Number.isInteger(i)&&i>=0&&i<4?i:-1}

const gardenRarityNames={common:'普通',rare:'稀有',precious:'珍藏',legendary:'传说'};
const gardenDescriptions={ghostorchid:'即使无人看见，也可以自在地盛开。',nightdevour:'将曾经的挫折，化为自己的养分。',moonshadow:'每一次重新开始，都是一次蜕变。',batflower:'在幽暗处也能盛放，不必为偶尔的偏离责备自己。',ghostpipe:'无需追逐阳光，仍能在自己的道路上生长。',glowmushroom:'曾经的迷途，也可以成为重新出发的微光。',quietstar:'不必追赶光，安静地活着，也会有自己的微光。',"sunflower":"追随光的方向，把平凡的日子酿成温暖。","bamboo":"虚心向上，在每一节里积蓄成长。","cactus":"即使少有滋养，也能坚韧地守候。","tulip":"春日里，一份安静而真诚的心意。","oak":"慢慢扎根，把岁月长成自己的庇护。","lotus":"在静水中生长，不被纷扰带走。","cherry":"珍惜短暂盛开的美好时光。","daisy":"微小的快乐，也值得认真收藏。","lavender":"给忙碌的日子留下一缕宁静。","maple":"把季节的变化化成温柔的馈赠。","chrysanthemum":"在深秋仍然选择盛放。","plum":"寒意未尽，也敢迎接新的开始。","camellia":"不必追赶春天，自有绽放的时刻。","snowdrop":"最冷的日子里藏着新的希望。","pine":"在漫长季节中保持自己的姿态。","fern":"在静谧的角落舒展生命。","ivy":"沿着自己的方向，慢慢攀援。","rose":"每一次认真付出，都值得珍藏。","shamrock":"平常日子中的一点幸运。","clover":"偶然的小幸运，来自持续的耕耘。","redmushroom":"林间一抹俏皮的暖意。","brownmushroom":"在幽静的森林中悄悄长成。","coconut":"向往自由与温暖的海岸。","wheat":"把每一份投入积成丰盈的收获。","winterfir":"在寒冬守护一份长久的温暖。","strawberry":"为平淡日常收藏一点甜意。","blueberry":"细小的积累也有饱满的回报。","grape":"一颗颗努力连成丰盛的果实。","peach":"在恰好的时节迎来自己的成果。","apple":"稳定而朴素的努力，终有收获。","cherryfruit":"把微小的喜悦挂满枝头。","lemon":"酸甜交织也是生活的滋味。","orange":"收藏属于日常的明亮与温暖。","pear":"以温和的节奏积蓄丰盈。","coral":"在缓慢的岁月里织成自己的家园。","pearl":"将漫长守候化为温润的珍宝。","jellyfish":"随潮汐起伏，依然自在漂游。","dove":"带着安宁的心意飞向远方。","dodo":"珍藏曾经存在过的独特生命。","eagle":"在辽阔天地间寻找自己的方向。","peacock":"不畏展现属于自己的光彩。","swan":"以从容的姿态穿过时光。","flamingo":"在自己的节奏中保持轻盈。","phoenix":"在一次次重启中重新获得力量。","unicorn":"守护那些看似遥远的梦想。","sunspirit":"为每一个清晨收藏一份光。","snowspirit":"在寒冷之中守护纯净的心意。","wingspirit":"让勇气与自由陪伴每一次远行。","crystaltree":"把每一次积累凝成澄澈的光。","moonflower":"在安静的夜晚为梦想留一束光。","rockspirit":"以沉稳的力量守护缓慢的成长。","hydrangea":"细碎的努力终能聚成丰盛的花团。","lilyofthevalley":"轻柔地提醒自己，幸福也可以很简单。","peony":"不慌不忙，盛开成自己的模样。","gardenia":"让清新的心意停留在平凡日常。","jasmine":"把细小的温柔积成一室芬芳。","lily":"在漫长等待之后迎来从容与澄明。","wisteria":"以柔韧的姿态向着光生长。","osmanthus":"悄悄积攒属于秋日的甜美回忆。","starflower":"每一份坚持，都是点亮夜空的微光。","nightlotus":"即使身处漫长黑夜，也不放弃希望。","dewspirit":"在新的一天，收集细小而清新的勇气。","icerose":"让坚定的心意在严寒中依然闪耀。","magnolia":"在春风尚轻时，静静迎接新的开始。","spiderlily":"即使走过不同的季节，也不忘来时的心意。","cottonrose":"在渐凉的日子里，依然保持柔软与明亮。","cosmos":"让自由生长的心，享受每一寸秋日阳光。","wintersweet":"在寒风里积蓄芬芳，等待自己的时刻。","narcissus":"清澈而坚定地迎接岁月的新篇章。","cyclamen":"在安静的冬日，也为生活留一抹亮色。","christmasrose":"不必等到春暖，生命自有绽放的勇气。","snakeplant":"在寻常的日子里，稳稳地向上生长。","monstera":"每一次舒展，都是为自己打开新的空间。","waterlily":"在水面静静舒展，让时间慢下来。","seahorse":"以温柔而独特的姿态，寻找自己的方向。","koi":"随水而行，把每一次坚持化为绵长的好运。","starfish":"即使静居海底，也有自己的光芒。","seaturtle":"不急于抵达，漫长的旅途自有意义。","kingfisher":"耐心守候，捕捉日常中闪耀的一瞬。","owl":"在宁静的夜晚，倾听自己内心的声音。","hummingbird":"轻盈地穿过花间，把细小的喜悦带回家。","crane":"保持从容，向着更辽阔的天地展开双翼。","auroradeer":"让微光汇聚成天空中绚烂的色彩。","starwing":"以星光织成羽翼，飞向每一个新的可能。","ginkgo":"将一路积攒的时光，染成金色的温柔。","cathaya":"在幽深山林中守望，珍惜漫长而独特的生命。","birch":"以清朗的姿态扎根，在岁月里安静向上。","willow":"任风吹过枝头，以柔韧的心面对每一次变化。"};
const gardenRarityOverrides={ghostorchid:'rare',quietstar:'legendary',hydrangea:'rare',lilyofthevalley:'rare',peony:'rare',gardenia:'rare',jasmine:'rare',lily:'rare',wisteria:'rare',osmanthus:'rare',magnolia:'rare',spiderlily:'rare',cottonrose:'rare',cosmos:'rare',wintersweet:'rare',narcissus:'rare',cyclamen:'rare',christmasrose:'rare',snakeplant:'rare',monstera:'rare'};
function gardenMeta(id){
 const r=gardenSpeciesRow(id),rarity=gardenRarityOverrides[r[0]]||(r[3]!==-2?'common':r[4]>=12?'legendary':r[4]>=6?'precious':'rare');
 return {id:r[0],name:r[1],rarity,series:r[5]==='幻境'?'fantasy':'real',season:r[3],group:r[5],unlockCost:r[4],poisonCost:gardenPoisonCost(r[0]),description:gardenDescriptions[r[0]]||gardenStages[r[6]][0][1]};
}
function gardenSeedAvailable(r,season=gardenSeedSeason()){return r[3]===gardenSeedSeason(season)||r[3]===-2&&state.gardenUnlocked.includes(r[0])}
function gardenUnlockStatus(r){return r[3]!==-2?'free':state.gardenUnlocked.includes(r[0])?'unlocked':'locked'}
function gardenRarityLabel(r){return gardenRarityNames[gardenMeta(r[0]).rarity]}
function gardenSeedChoices(i=gardenSeedSeason()){return gardenSpecies.filter(row=>gardenSeedAvailable(row,i))}
function gardenSeasonLabel(i){return i===-2?'特殊':i===-1?'常青':gardenSeasonNames[i]||'常青'}
function gardenFields(p){let row=gardenSpeciesRow(p.plant);return {plant:row[0],seedSeason:row[3],gardenSince:Number.isFinite(jord(p.gardenSince))?p.gardenSince:date(),paused:p.paused===true,...(p.habitGarden?{habitGarden:gardenHabitFields(p.habitGarden)}:{})}}
function gardenComplete(p,logs=state?.log||[]){return !journeyOngoing(p)&&p.total>0&&jdone(p,logs)>=p.total}
const gardenMatureLabels={flower:'亭亭玉立',tree:'枝繁叶茂',herb:'郁郁葱葱',fungus:'茁壮长成',fruit:'硕果累累',waterplant:'清姿绰约',marine:'生机焕发',bird:'羽翼丰满',fantasy:'灵光焕发'};
const GARDEN_HABIT_CREDITS=840;
function gardenHabitFields(v={}){const safe=n=>Number.isSafeInteger(n)&&n>=0?n:0;return {bank:Math.min(safe(v.bank),Math.floor(Number.MAX_SAFE_INTEGER/(v.version===2?1:7)))*(v.version===2?1:7),harvested:safe(v.harvested),since:validPlanDay(v.since)?v.since:'',planted:validPlanDay(v.planted)?v.planted:'',version:2}}
function gardenHabitStats(p,day=date(),logs=state?.log||[]){
 const h=gardenHabitFields(p.habitGarden||{}),period=journeyGoalPeriod(p),unit=period==='week'?280:40,threshold=period==='week'?3:21,from=Math.max(journeyGoalSince(p),validPlanDay(h.since)?jord(h.since):-Infinity,validPlanDay(h.planted)?jord(h.planted):validPlanDay(p.gardenSince)?jord(p.gardenSince):jord(day)),buckets=new Map();
 for(const r of journeyRecords(p,logs)){const n=jord(r.day);if(n<from||n>jord(day)||!(r.minutes>0))continue;const k=period==='week'?n-(new Date(n*JDAY).getUTCDay()+6)%7:n;buckets.set(k,(buckets.get(k)||0)+r.minutes)}
 const met=[...buckets.values()].filter(m=>m>=journeyGoalMinutes(p)).length,total=h.bank+met*unit,harvested=Math.max(h.harvested,Math.floor(total/GARDEN_HABIT_CREDITS)),progress=Math.max(0,total-harvested*GARDEN_HABIT_CREDITS);
 return {total,harvested,progress,units:progress/unit,threshold,period,percent:progress/GARDEN_HABIT_CREDITS*100};
}
function gardenHabitCommit(p,logs=state?.log||[],legacy=false){
 if(!journeyOngoing(p))return;
 let h=gardenHabitFields(p.habitGarden||{});
 if(!h.planted){
  h.planted=validPlanDay(p.gardenSince)?p.gardenSince:date();
  // Legacy saves had no independent planting boundary. Preserve their already
  // counted pre-boundary credit at the OLD rate, never retroactively at the new rate.
  if(legacy&&p.habitGarden){
   const planting=jord(h.planted),period=journeyGoalPeriod(p),from=Math.max(journeyGoalSince(p),validPlanDay(h.since)?jord(h.since):-Infinity),oldBuckets=new Map();
   for(const r of journeyRecords(p,logs)){const n=jord(r.day);if(n<from||n>=planting||!(r.minutes>0))continue;const k=period==='week'?n-(new Date(n*JDAY).getUTCDay()+6)%7:n;if(period==='week'&&k+6>=planting)continue;oldBuckets.set(k,(oldBuckets.get(k)||0)+r.minutes)}
   h.bank+=Array.from(oldBuckets.values()).filter(m=>m>=journeyGoalMinutes(p)).length*(period==='week'?210:28);
  }
 }
 p.habitGarden=h;let s=gardenHabitStats(p,date(),logs);
 p.habitGarden={...h,harvested:s.harvested};
}
function gardenHabitRebase(p){const s=gardenHabitStats(p);p.habitGarden={...gardenHabitFields(p.habitGarden||{}),planted:p.habitGarden?.planted||p.gardenSince||date(),bank:Math.max(s.total,s.harvested*GARDEN_HABIT_CREDITS),harvested:s.harvested,since:jfrom(jord(date())+1)}}
function gardenMature(p,logs=state?.log||[]){return journeyOngoing(p)?gardenHabitStats(p,date(),logs).harvested>0:gardenComplete(p,logs)}
function gardenState(p,day=date()){
 let now=jord(day),start=jord(p.start),since=jord(p.gardenSince),species=gardenSpeciesRow(p.plant),percent=journeyOngoing(p)?gardenHabitStats(p,day).percent:p.total?Math.max(0,Math.min(100,jdone(p)/p.total*100)):0;
 let stages=gardenStages[species[6]],stage=journeyOngoing(p)?(percent>=100?5:percent>=13/21*100?4:percent>=7/21*100?3:percent>=3/21*100?2:percent>=1/21*100?1:0):(percent>=100?5:percent>=80?4:percent>=50?3:percent>=20?2:percent>0?1:0);
 let last=journeyRecords(p).filter(r=>jord(r.day)<=now&&jord(r.day)>=start&&(r.minutes>0||r.quantity>0)).map(r=>r.day).sort().pop()||'';
 let anchor=Math.max(start-1,Number.isFinite(since)?since-1:start-1,last?jord(last):start-1),missed=jslots(p,anchor+1,now-1);
 if(journeyTimeGoal(p))missed=0;
 let health=gardenComplete(p)?'complete':p.paused?'paused':journeyOngoing(p)?(last?'healthy':'waiting'):!p.total||now<start?'waiting':missed>=6?'dormant':missed>=4?'wilted':missed>=2?'dry':'healthy';
 let label={complete:gardenMatureLabels[species[6]],paused:'休养中',waiting:'等待培育',dormant:'进入休眠',wilted:'成长暂缓',dry:'需要滋养',healthy:missed?'状态稳定':'生机盎然'}[health];
 if(journeyOngoing(p)&&!p.paused&&last)label='状态稳定';
 return {species:species[1],seedSeason:species[3],icon:stage===5?(species[2]||'✦'):'',stage:stages[stage][0],stageIndex:stage,nextStage:stages[stage+1]?.[0]||'',description:stages[stage][1],percent,missed:health==='paused'||health==='complete'||health==='waiting'?0:missed,health,label,last};
}
function gardenCard(p){let g=gardenState(p),steps=Array.from({length:6},(_,i)=>'<span class="'+(i===g.stageIndex?'current':i<g.stageIndex?'reached':'')+'"></span>').join(''),next=g.nextStage?'下一阶段：'+g.nextStage:'最终形态已揭晓',habit=journeyOngoing(p)?gardenHabitStats(p):null,missed=habit?' · '+jf(habit.units)+' / '+habit.threshold+(habit.period==='week'?' 达标周':' 达标日'):g.missed?' · 错过 '+g.missed+' 次计划':'';return '<div class="garden-plant garden-minimal garden-'+g.health+'">'+(g.icon?'<div class="garden-illustration" role="img" aria-label="'+esc(g.species)+'"><span aria-hidden="true">'+gardenVisual(p.plant)+'</span></div>':'')+'<div class="garden-copy"><div class="garden-status-head"><strong>'+esc(g.species)+'</strong><span class="garden-status-label">'+esc(g.label)+'</span></div><div class="garden-status-meta"><small>'+esc(gardenSeasonLabel(g.seedSeason))+'种子</small><small>'+esc(g.stage)+' · '+(g.stageIndex+1)+'/6</small></div><div class="garden-stage-track" role="progressbar" aria-label="成长阶段" aria-valuemin="1" aria-valuemax="6" aria-valuenow="'+(g.stageIndex+1)+'" aria-valuetext="'+esc(g.stage)+'">'+steps+'</div><div class="garden-next">'+esc(next+missed)+'</div>'+(['dry','wilted','dormant'].includes(g.health)?'<small class="garden-next">上次推进：'+esc(g.last||'暂无记录')+'</small>':'')+(habit?'<div class="habit-harvest"><span>第 '+(habit.harvested+1)+' 株 · 持续培育</span>'+(habit.harvested?'<strong>'+gardenStageVisual(p.plant,5)+' 已培育 '+habit.harvested+' 株</strong>':'')+'</div>':'')+'</div></div>'}
function gardenPlantField(p,existing=false,season=gardenSeedSeason()){
 if(existing){let row=gardenSpeciesRow(p.plant);return '<div class="seed-lock"><small>已选择 · '+esc(gardenSeasonLabel(row[3]))+'种子</small><strong>'+(gardenMature(p)?gardenVisual(row[0])+' ':'')+esc(row[1])+'</strong><p class="muted">培育对象在旅程创建时确定，不随季节更替而改变。</p></div>'}
 let rows=gardenSeedChoices(season),label=gardenSeasonLabel(season);return '<fieldset class="seed-picker"><legend>'+esc(label)+'专属种子'+(rows.some(r=>r[3]===-2)?'及已解锁物种':'')+'</legend><div class="seed-grid">'+rows.map(([id,n,e,s],i)=>'<label class="seed-option"><input type="radio" name="plant" value="'+id+'" '+(i===0?'checked':'')+' required><span class="seed-face"><strong>'+esc(n)+'</strong><small>'+esc((s===-2?'已解锁':label)+' · '+gardenRarityNames[gardenMeta(id).rarity])+'</small></span></label>').join('')+'</div><p class="muted">依据当前内在四季开放免费种子。特殊物种永久解锁；完成旅程后揭晓最终形态。</p></fieldset>'
}
function gardenTogglePause(id){
 let p=jproject(id);if(!p||gardenComplete(p))return false;
 let t=state.timer;if(t.journeyId===id&&(focusLocked(t))){toast('请先结束关联专注。');return false}
 if(!p.paused&&t.journeyId===id){t.journeyId=''}
 p.paused=!p.paused;if(!p.paused)p.gardenSince=date();save();closeModal();render();toast(p.paused?'旅程已暂停，生命休养中。':'旅程已恢复，生命重新获得滋养。');return true;
}
function gardenPauseButton(p){return gardenComplete(p)?'':'<button class="ghost full garden-pause" onclick="gardenTogglePause(\''+p.id+'\')">'+(p.paused?'恢复旅程':'暂停旅程')+'</button>'}
function gardenSection(items,card){let active=items.filter(p=>!p.paused&&!gardenComplete(p)),paused=items.filter(p=>p.paused&&!gardenComplete(p)),done=items.filter(p=>gardenComplete(p));return active.map(card).join('')+(!active.length?'<div class="empty">暂无进行中的旅程。</div>':'')+(paused.length?'<details class="garden-archive"><summary>休养中的旅程 · '+paused.length+'</summary>'+paused.map(card).join('')+'</details>':'')+(items.some(p=>journeyOngoing(p)&&gardenHabitStats(p).harvested)?'<details class="garden-archive"><summary>持续培育花园 · '+items.filter(journeyOngoing).reduce((n,p)=>n+gardenHabitStats(p).harvested,0)+' 株成熟生命</summary>'+items.filter(p=>journeyOngoing(p)&&gardenHabitStats(p).harvested).map(p=>'<div class="habit-harvest habit-archive"><span>'+gardenStageVisual(p.plant,5)+' '+esc(p.name)+'</span><strong>'+gardenHabitStats(p).harvested+' 株</strong></div>').join('')+'</details>':'')+(done.length?'<details class="garden-archive"><summary>成长花园 · '+done.length+' 个成熟生命</summary>'+done.map(card).join('')+'</details>':'')}

const gardenGroups=['花境','树境','森境','果境','水境','灵境','幻境'];
function tomatoUnits(m){return Number.isFinite(m)&&m>=0?2*Math.floor(m/25)+(m%25>=20?1:0):0}
function tomatoCount(){return state.tomatoHalfUnits/2}
function tomatoAward(l,m){if(!l||Object.prototype.hasOwnProperty.call(l,'tomatoHalfUnits'))return 0;let n=tomatoUnits(m);if(!Number.isSafeInteger(state.tomatoHalfUnits+n))return 0;l.tomatoHalfUnits=n;state.tomatoHalfUnits+=n;return n/2}
function gardenKnownIds(v,paid=false){return Array.isArray(v)?[...new Set(v.filter(id=>gardenSpecies.some(r=>r[0]===id&&(!paid||r[3]===-2))))]:[]}
function gardenMigrate(s){s.poisonTomatoes=Number.isSafeInteger(s.poisonTomatoes)&&s.poisonTomatoes>=0?s.poisonTomatoes:0;s.tomatoHalfUnits=Number.isSafeInteger(s.tomatoHalfUnits)&&s.tomatoHalfUnits>=0?s.tomatoHalfUnits:0;s.gardenUnlocked=gardenKnownIds(s.gardenUnlocked,true);s.gardenCollection=gardenKnownIds(s.gardenCollection);s.gardenPending=gardenKnownIds(s.gardenPending).filter(id=>s.gardenCollection.includes(id));for(let p of s.journeys||[]){gardenHabitCommit(p,s.log,true);let row=gardenSpeciesRow(p.plant);if(row[3]===-2&&!s.gardenUnlocked.includes(row[0]))s.gardenUnlocked.push(row[0]);if(gardenMature(p,s.log)&&!s.gardenCollection.includes(row[0]))s.gardenCollection.push(row[0])}return s}
function gardenCapture(){for(let p of state.journeys||[]){gardenHabitCommit(p);if(gardenMature(p)&&!state.gardenCollection.includes(p.plant)){state.gardenCollection.push(p.plant);state.gardenPending.push(p.plant)}}}
function tomatoSpend(kind,n=1){if(!['eat','sell'].includes(kind)||!Number.isSafeInteger(n)||n<1||n>Math.floor(tomatoCount()))return false;let amount=5*n,coins=kind==='sell'?amount:0,xp=kind==='eat'?amount:0;if(![state.coins+coins,state.xp+xp,state.attr[2]+xp].every(Number.isSafeInteger))return false;state.tomatoHalfUnits-=2*n;gain(coins,xp,2);log((kind==='eat'?'食用':'兑换')+'专注番茄 × '+n,coins,xp,'tomato');state.log[0].tomatoSpent=n;if(kind==='eat')state.log[0].cat=2;save();return true}
function tomatoSpendForm(kind){if(!['eat','sell'].includes(kind)||tomatoCount()<1)return;let max=Math.floor(tomatoCount()),eat=kind==='eat';modal(eat?'食用番茄':'兑换金币','<p>每颗 '+(eat?'水 · 身心 +5 XP（计入角色总 XP）':'兑换 5 金币')+'。半颗可累积，暂不可单独使用。</p><form id="tomatoform">'+field('数量','count',1,'number','min="1" max="'+max+'" step="1"')+'<button class="primary full">确认'+(eat?'食用':'兑换')+'</button></form>');el('tomatoform').onsubmit=e=>{e.preventDefault();if(!tomatoSpend(kind,Number(new FormData(e.target).get('count')))){toast('请检查番茄数量。');return}closeModal();render();if(page==='focus'&&!el('modal').innerHTML)focusTomatoWallet();toast(eat?'水元素获得成长。':'金币已到账。')}}
function gardenCanUnlock(r){return !!r&&r[3]===-2&&r[0]!==gardenEchoId&&!state.gardenUnlocked.includes(r[0])&&state.tomatoHalfUnits>=2*r[4]&&state.poisonTomatoes>=gardenPoisonCost(r[0])}
function gardenUnlock(id){const r=gardenSpecies.find(x=>x[0]===id);if(!gardenCanUnlock(r))return false;const before=JSON.stringify(state),poison=gardenPoisonCost(id);state.tomatoHalfUnits-=2*r[4];state.poisonTomatoes-=poison;state.gardenUnlocked.push(id);log('解锁物种 · '+r[1],0,0,'tomato');state.log[0].tomatoSpent=r[4];if(poison)state.log[0].poisonSpent=poison;if(!save()){state=JSON.parse(before);return false}return true}
function gardenBuy(id){let r=gardenSpecies.find(x=>x[0]===id&&x[3]===-2);if(!gardenCanUnlock(r)||!confirm('消耗 '+r[4]+' 颗普通番茄'+(gardenPoisonCost(id)?'和 '+gardenPoisonCost(id)+' 颗毒番茄':'')+'，永久解锁「'+r[1]+'」？'))return;if(gardenUnlock(id)){render();gardenShop(gardenShopFilters,true);toast('已解锁，可在新旅程中选择。')}}
function tomatoActions(){return '<div class="tomato-actions"><button onclick="tomatoSpendForm(\'eat\')" '+(tomatoCount()<1?'disabled':'')+'>食用<small>每颗 +5 XP</small></button><button onclick="tomatoSpendForm(\'sell\')" '+(tomatoCount()<1?'disabled':'')+'>兑换金币<small>每颗 +5 金币</small></button><button onclick="gardenShop()">种子商店<small>永久解锁</small></button></div><button class="tomato-purify" onclick="poisonPurifyForm()" '+(state.poisonTomatoes<1||tomatoCount()<2?'disabled':'')+'>净化毒番茄 · 每颗消耗2个普通番茄</button>'}


function gardenRarityMarkup(r){
 const m=gardenMeta(r[0]);
 return '<span class="garden-rarity garden-rarity-'+m.rarity+'"><span aria-hidden="true"></span>'+esc(gardenRarityNames[m.rarity])+'</span>';
}
function gardenCatalogProgress(rows){
 const collected=rows.filter(r=>state.gardenCollection.includes(r[0])).length,total=rows.length;
 return {collected,total,percent:total?Math.round(collected/total*100):0};
}
function gardenCatalogBar(p,label){
 return '<div class="garden-progress" role="progressbar" aria-label="'+esc(label)+'" aria-valuemin="0" aria-valuemax="'+Math.max(1,p.total)+'" aria-valuenow="'+p.collected+'"><span style="width:'+p.percent+'%"></span></div>';
}
function gardenCatalogModal(title,body,preserve=false,focusId=''){
 const old=preserve?el('modal').querySelector?.('.sheet'):null,top=old?.scrollTop||0;
 modal(title,body,'journal-sheet');
 if(preserve){const sheet=el('modal').querySelector?.('.sheet');if(sheet)sheet.scrollTop=top;if(focusId)document.getElementById(focusId)?.focus?.({preventScroll:true});}
}
function gardenCatalogSelect(id,label,options,value,action){
 return '<label class="garden-catalog-select"><span>'+esc(label)+'</span><select id="'+esc(id)+'" aria-label="'+esc(label)+'" onchange="'+action+'">'+options.map(([v,n])=>'<option value="'+esc(v)+'" '+(value===v?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select></label>';
}
function gardenShopCard(r){
 const unlocked=state.gardenUnlocked.includes(r[0]),paid=r[3]===-2,available=gardenSeedAvailable(r),seen=state.gardenCollection.includes(r[0]);
 const action=paid?'<button type="button" '+(!gardenCanUnlock(r)?'disabled':'')+' onclick="gardenBuy(\''+r[0]+'\')">'+(unlocked?'已解锁':tomatoIcon()+' '+r[4]+(gardenPoisonCost(r[0])?' + '+poisonIcon()+' '+gardenPoisonCost(r[0]):' · 解锁'))+'</button>':'<small class="garden-free-note">'+(available?'当前可选 · 免费':'当前未开放 · 免费')+'</small>';
 return '<div class="card seed-shop-item garden-shop-card" data-garden-id="'+r[0]+'"><div class="garden-shop-card-head"><span class="garden-shop-art'+(seen?' is-seen':'')+'" aria-hidden="true">'+(seen?gardenVisual(r[0]):'？')+'</span><div><strong>'+esc(r[1])+'</strong><div class="garden-shop-meta"><small>'+esc(r[5])+'</small>'+gardenRarityMarkup(r)+'</div></div></div>'+action+'</div>';
}
function gardenShopSections(season=gardenSeedSeason()){
 return [
 {key:'season',title:'当季种子',note:season<0?'内在四季未启用，当前可选择常青种子。':gardenSeasonLabel(season)+'免费开放，无需兑换。',rows:season<0?[]:gardenSpecies.filter(r=>r[3]===season)},
 {key:'evergreen',title:'常青种子',note:season<0?'当前免费开放。':'内在四季启用期间，常青种子暂不开放。',rows:gardenSpecies.filter(r=>r[3]===-1)},
 {key:'special',title:'特殊种子',note:'兑换后永久解锁，不受季节限制。',rows:gardenSpecies.filter(r=>r[3]===-2&&r[0]!==gardenEchoId&&!gardenPoisonCost(r[0])&&gardenMeta(r[0]).rarity!=='legendary')},
 {key:'legendary',title:'传说种子',note:'稀世生命，兑换后永久解锁。',rows:gardenSpecies.filter(r=>r[3]===-2&&r[0]!==gardenEchoId&&!gardenPoisonCost(r[0])&&gardenMeta(r[0]).rarity==='legendary')},
 {key:'shadow',title:'暗境种子',note:'普通番茄与毒番茄共同兑换，永久解锁。分心记录不是新的专注奖励。',rows:gardenSpecies.filter(r=>gardenPoisonCost(r[0])>0)}
 ];
}

const gardenShopOptions={
 section:[['all','全部种子'],['season','当季种子'],['evergreen','常青种子'],['special','特殊种子'],['legendary','传说种子'],['shadow','暗境种子']],
 group:[['all','全部境域'],...gardenGroups.map(x=>[x,x])],
 status:[['all','全部状态'],['available','当前可选'],['affordable','可兑换'],['locked','待解锁'],['unlocked','已解锁'],['unseen','待培育']]
};
let gardenShopFilters={};
function gardenShopNormalize(filters={}){
 return Object.fromEntries(Object.entries(gardenShopOptions).map(([k,opts])=>[k,opts.some(([v])=>v===filters[k])?filters[k]:'all']));
}
function gardenShopFilteredSections(filters={},season=gardenSeedSeason()){
 const q=gardenShopNormalize(filters);
 return gardenShopSections(season).filter(s=>q.section==='all'||q.section===s.key).map(s=>({...s,rows:s.rows.filter(r=>{
  const unlocked=gardenUnlockStatus(r),seen=state.gardenCollection.includes(r[0]);
  return (q.group==='all'||q.group===r[5])&&(q.status==='all'||q.status==='available'&&gardenSeedAvailable(r,season)||q.status==='affordable'&&gardenCanUnlock(r)||q.status==='locked'&&unlocked==='locked'||q.status==='unlocked'&&unlocked==='unlocked'||q.status==='unseen'&&!seen);
 })})); 
}
function gardenShopFilter(key,value){
 if(!Object.prototype.hasOwnProperty.call(gardenShopOptions,key))return;
 gardenShop({...gardenShopFilters,[key]:value},true,'garden-shop-'+key);
}
function gardenShop(filters={},preserve=false,focusId=''){
 const q=gardenShopNormalize(filters);gardenShopFilters=q;
 const sections=gardenShopFilteredSections(q),active=Object.values(q).some(v=>v!=='all'),count=sections.reduce((n,s)=>n+s.rows.length,0);
 const controls=[['section','分区'],['group','境域'],['status','状态']].map(([k,label])=>gardenCatalogSelect('garden-shop-'+k,label,gardenShopOptions[k],q[k],"gardenShopFilter('"+k+"',this.value)")).join('');
 const body='<div class="garden-shop-balance"><div>'+tomatoIcon()+' <strong>'+tomatoCount()+'</strong><small>专注番茄</small></div><div>'+poisonIcon()+' <strong class="poison-count">'+state.poisonTomatoes+'</strong></div><button type="button" class="ghost" onclick="gardenDex()">生物图鉴</button></div><div class="garden-catalog-controls">'+controls+'</div><div class="garden-catalog-heading garden-results"><small>'+count+' 种 · 成熟后揭晓插画</small>'+(active?'<button type="button" class="ghost" onclick="gardenShop({},true)">清除筛选</button>':'')+'</div>'+sections.map(s=>{
  const open=active||s.key==='special'||s.key==='season'&&gardenSeedSeason()>=0||s.key==='evergreen'&&gardenSeedSeason()<0;
  const visible=s.rows.length||!active;
  return visible?'<details class="garden-shop-section" data-garden-section="'+s.key+'" '+(open?'open':'')+'><summary><span>'+s.title+'</span><small>'+s.rows.length+' 种</small><span class="garden-chevron" aria-hidden="true">⌄</span></summary><p class="muted">'+esc(s.note)+'</p>'+(s.rows.length?'<div class="seed-shop-grid">'+s.rows.map(gardenShopCard).join('')+'</div>':'')+'</details>':'';
 }).join('')+(count?'':'<p class="empty">暂无符合筛选条件的种子。</p>');
 gardenCatalogModal('种子商店',body,preserve,focusId);
}
const gardenDexOptions={
 group:[['all','全部境域'],...gardenGroups.map(x=>[x,x])],
 season:[['all','全部季节'],['0','冬季'],['1','春季'],['2','夏季'],['3','秋季'],['-1','常青'],['-2','特殊']],
 rarity:[['all','全部稀有度'],...Object.entries(gardenRarityNames)],
 collected:[['all','全部收藏状态'],['seen','已培育'],['unseen','待培育']],
 unlock:[['all','全部解锁状态'],['free','免费种子'],['unlocked','已解锁'],['locked','待解锁']],
 series:[['all','全部系列'],['real','现实生物'],['fantasy','幻想生物']]
};
let gardenDexFilters={};
function gardenDexNormalize(filters={}){
 return Object.fromEntries(Object.entries(gardenDexOptions).map(([k,opts])=>[k,opts.some(([v])=>v===filters[k])?filters[k]:'all']));
}
function gardenDexRows(filters={}){
 const q=gardenDexNormalize(filters);
 return gardenVisibleSpecies().filter(r=>{
  const m=gardenMeta(r[0]),seen=state.gardenCollection.includes(r[0]);
  return (q.group==='all'||q.group===r[5])&&(q.season==='all'||q.season===String(r[3]))&&(q.rarity==='all'||q.rarity===m.rarity)&&(q.collected==='all'||q.collected===(seen?'seen':'unseen'))&&(q.unlock==='all'||q.unlock===gardenUnlockStatus(r))&&(q.series==='all'||q.series===m.series);
 });
}

function gardenDexFilter(key,value){
 if(!Object.prototype.hasOwnProperty.call(gardenDexOptions,key))return;
 gardenDex({...gardenDexFilters,[key]:value},true,'garden-dex-'+key);
}
function gardenDexCard(r){
 const seen=state.gardenCollection.includes(r[0]),status=seen?'已培育':gardenUnlockStatus(r)==='locked'?'待解锁':'待培育';
 const content='<span class="garden-dex-art'+(seen?' is-seen':'')+'" aria-hidden="true">'+(seen?gardenVisual(r[0]):'？')+'</span><strong>'+esc(r[1])+'</strong>'+gardenRarityMarkup(r)+'<small class="garden-dex-status">'+status+'</small>';
 return seen?'<button type="button" class="seed-face garden-dex-card is-collected" data-garden-id="'+r[0]+'" aria-label="'+esc(r[1])+' · 查看详情" onclick="gardenDexDetail(\''+r[0]+'\')">'+content+'</button>':'<div class="seed-face garden-dex-card" data-garden-id="'+r[0]+'">'+content+'</div>';
}
function gardenDexDetail(id){
 const r=gardenSpecies.find(r=>r[0]===id);
 if(!r||!state.gardenCollection.includes(id))return false;
 const m=gardenMeta(id),status=gardenUnlockStatus(r);
 const body='<div class="garden-detail"><div class="garden-detail-art" role="img" aria-label="'+esc(r[1])+'">'+gardenVisual(id)+'</div><h3>'+esc(r[1])+'</h3>'+gardenRarityMarkup(r)+'<p class="garden-detail-description">'+esc(m.description)+'</p><dl><div><dt>境域</dt><dd>'+esc(r[5])+'</dd></div><div><dt>种子</dt><dd>'+esc(gardenSeasonLabel(r[3]))+'</dd></div><div><dt>解锁</dt><dd>'+(status==='free'?'免费种子':'永久解锁')+'</dd></div><div><dt>收藏</dt><dd>已培育</dd></div></dl></div><button type="button" class="full" onclick="gardenDex(gardenDexFilters)">返回图鉴</button>';
 gardenCatalogModal('生物详情',body);return true;
}
function gardenDex(filters={},preserve=false,focusId=''){
 const q=gardenDexNormalize(filters);gardenDexFilters=q;
 const rows=gardenDexRows(q),p=gardenCatalogProgress(rows),total=gardenCatalogProgress(gardenVisibleSpecies()),active=Object.values(q).some(v=>v!=='all');
 const labels={group:'境域',season:'季节',rarity:'稀有度',collected:'收藏',unlock:'解锁',series:'系列'};
 const controls=keys=>keys.map(k=>gardenCatalogSelect('garden-dex-'+k,labels[k],gardenDexOptions[k],q[k],"gardenDexFilter('"+k+"',this.value)")).join('');
 const more=['season','unlock','series'],advanced=more.filter(k=>q[k]!=='all').length;
 const advancedOpen=advanced>0||more.some(k=>focusId==='garden-dex-'+k);
 const groups=gardenGroups.map(group=>({group,rows:rows.filter(r=>r[5]===group),progress:gardenCatalogProgress(gardenVisibleSpecies().filter(r=>r[5]===group))})).filter(g=>g.rows.length);
 const summary='<div class="garden-dex-total"><div><div><small>已点亮生命 · 永久收藏</small><strong>'+total.collected+' / '+total.total+'</strong></div><button type="button" class="ghost" onclick="gardenShop()">种子商店</button></div>'+gardenCatalogBar(total,'图鉴收藏进度')+'</div>';
 const filtersHtml='<div class="garden-catalog-controls">'+controls(['group','collected','rarity'])+'</div><details class="garden-dex-advanced" '+(advancedOpen?'open':'')+'><summary>更多筛选'+(advanced?' · '+advanced+' 项':'')+'<span class="garden-chevron" aria-hidden="true">⌄</span></summary><div class="garden-catalog-controls">'+controls(more)+'</div></details>';
 const body=summary+filtersHtml+'<div class="garden-catalog-heading garden-results"><small>当前 '+p.collected+' / '+p.total+' 已培育</small>'+(active?'<button type="button" class="ghost" onclick="gardenDex({},true)">清除筛选</button>':'')+'</div>'+(groups.length?groups.map(g=>{
  const progress=g.progress,visible=gardenCatalogProgress(g.rows);
  return '<section class="garden-catalog-section" data-garden-group="'+esc(g.group)+'"><div class="garden-catalog-heading"><h3>'+esc(g.group)+'</h3><small>收藏 '+progress.collected+' / '+progress.total+'</small></div>'+gardenCatalogBar(progress,g.group+'收藏进度')+(active?'<small class="garden-group-filtered">筛选结果 '+visible.collected+' / '+visible.total+'</small>':'')+'<div class="seed-grid garden-dex-grid">'+g.rows.map(gardenDexCard).join('')+'</div></section>';
 }).join(''):'<p class="empty">暂无符合筛选条件的生物。</p>');
 gardenCatalogModal('七境生物图鉴',body,preserve,focusId);
}
function gardenPresentPending(){if(!['journey','focus'].includes(page)||el('modal').innerHTML||!state.gardenPending.length)return;let id=state.gardenPending.shift(),r=gardenSpeciesRow(id);save();modal('生命觉醒','<div class="garden-celebration"><small>JOURNEY COMPLETE</small><div class="seed-emoji" aria-hidden="true">'+gardenVisual(r[0])+'</div><h2>'+esc(r[1])+'</h2><p>'+esc(gardenStages[r[6]][5][1])+'。你的努力已点亮生物图鉴。</p><button class="primary full" onclick="closeModal()">收入成长花园</button></div>')}

// Poison is a separate inventory resource, never an automatic XP, coin or EP penalty.
function tomatoIcon(poison=false){let fill=poison?'#786b91':'#c87d69',stroke=poison?'#5b4c74':'#a96151';return '<svg class="resource-icon resource-'+(poison?'poison poison-icon':'tomato tomato-icon')+'" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><path d="M49 30C28 12 8 29 12 52C16 78 35 89 50 82C69 90 90 70 89 48C88 27 67 16 49 30Z" fill="'+fill+'" stroke="'+stroke+'" stroke-width="3"/><path d="M50 34L30 27L42 23L35 14L51 22L63 13L59 26L76 29L57 35L50 44Z" fill="#839675"/><path d="M51 26Q46 12 55 7" stroke="#687c5b" stroke-width="6" fill="none" stroke-linecap="round"/>'+(poison?'<path d="M36 52Q36 41 50 41Q64 41 64 52Q64 62 57 63V69H43V63Q36 62 36 52Z" fill="#e4ddec"/><circle cx="44" cy="53" r="4" fill="#786b91"/><circle cx="56" cy="53" r="4" fill="#786b91"/><path d="M50 57L47 61H53Z" fill="#786b91"/>':'<path d="M22 46Q24 34 35 34" stroke="#e8ad99" stroke-width="6" fill="none" stroke-linecap="round"/>')+'</svg>'}
function poisonIcon(){return tomatoIcon(true)}
function poisonPurify(n=1){if(!Number.isSafeInteger(n)||n<1||n>state.poisonTomatoes||n>Math.floor(tomatoCount()/2))return false;state.tomatoHalfUnits-=4*n;state.poisonTomatoes-=n;log('净化毒番茄 × '+n,0,0,'tomato');state.log[0].tomatoSpent=2*n;state.log[0].poisonPurified=n;save();return true}
function poisonPurifyForm(){let max=Math.min(state.poisonTomatoes,Math.floor(tomatoCount()/2));if(max<1)return;modal('净化毒番茄','<p>每消耗2颗普通番茄，净化1颗毒番茄。不影响金币、XP、EP或旅程。</p><form id="poisonform">'+field('净化数量','count',1,'number','min="1" max="'+max+'" step="1"')+'<button class="primary full">确认净化</button></form>');let saved=false;el('poisonform').onsubmit=e=>{e.preventDefault();if(saved)return;if(!poisonPurify(Number(new FormData(e.target).get('count')))){toast('番茄数量不足或数量不正确。');return}saved=true;closeModal();render();if(page==='focus'&&!el('modal').innerHTML)focusTomatoWallet();toast('净化完成。')}}
