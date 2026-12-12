// Shiye taxonomy v3. ES module, no runtime conversion.
export const MATERIAL_TAXONOMY_VERSION=3;
export const guide=[
  {
    "id": "tape",
    "name": "胶带",
    "scope": "沿长度方向连续取用或按预设断点撕下的带状粘贴材料。独立贴片共用一卷离型纸时归贴纸。",
    "axis": "按承载图案的主基材。忽略离型纸、胶层和烫印层。",
    "details": [
      {
        "id": "tape.washi",
        "name": "和纸胶带",
        "definition": "明确标为和纸或和纸基材。"
      },
      {
        "id": "tape.paper",
        "name": "其他纸基胶带",
        "definition": "明确为非和纸纸基，如牛皮纸。仅知纸基时待细分。"
      },
      {
        "id": "tape.pet",
        "name": "PET胶带",
        "definition": "明确为聚酯 PET 膜基材，透明外观不足以判断。"
      },
      {
        "id": "tape.film",
        "name": "其他膜基胶带",
        "definition": "明确为非 PET 薄膜，如 PVC、PP 或醋酸纤维素膜。"
      },
      {
        "id": "tape.cloth",
        "name": "布基胶带",
        "definition": "承载层为织物或无纺布。"
      },
      {
        "id": "tape.foam",
        "name": "泡棉胶带",
        "definition": "以泡棉层承载，含立体泡棉胶带。"
      },
      {
        "id": "tape.foil",
        "name": "金属箔胶带",
        "definition": "整层金属箔承载，局部烫金不计。"
      },
      {
        "id": "tape.mixed",
        "name": "复合基材胶带",
        "definition": "多层材料共同承载且没有单一主基材。"
      },
      {
        "id": "tape.carrierless",
        "name": "无基材胶带",
        "definition": "揭去离型层后只有胶层，如无基材转移胶带。"
      }
    ]
  },
  {
    "id": "sticker",
    "name": "贴纸",
    "scope": "按独立贴片或单个图案取用，可带胶、吸附或转印。按产品预设的专门功能选择，普通装饰兜底。",
    "axis": "按设计功能，从专用到通用依次判定。",
    "details": [
      {
        "id": "sticker.reinforce",
        "name": "补强贴",
        "definition": "为加固孔洞、装订处等设计。"
      },
      {
        "id": "sticker.mount",
        "name": "固定贴",
        "definition": "专门固定照片或物品，如自粘相角、胶点。"
      },
      {
        "id": "sticker.seal",
        "name": "封口贴",
        "definition": "用于封装或封缄，含预制背胶火漆贴。"
      },
      {
        "id": "sticker.index",
        "name": "索引贴",
        "definition": "以跨页定位为目的的固定标签或凸耳。可揭式页面旗标归便签。"
      },
      {
        "id": "sticker.cover",
        "name": "遮盖贴",
        "definition": "专为覆盖、更正、遮挡已有内容设计。"
      },
      {
        "id": "sticker.calendar",
        "name": "日期日历贴",
        "definition": "主要提供日期、星期、月份或日历信息。"
      },
      {
        "id": "sticker.track",
        "name": "记录贴",
        "definition": "设有任务、打卡、评分或填写栏以记录状态。"
      },
      {
        "id": "sticker.label",
        "name": "标签贴",
        "definition": "供命名、分类、标价或标识对象。"
      },
      {
        "id": "sticker.decorate",
        "name": "装饰贴",
        "definition": "独立装饰或自由排字，包括人物、花卉、分隔条、仿邮票、字母贴。"
      }
    ]
  },
  {
    "id": "seal",
    "name": "印章",
    "scope": "按压或滚动产生印记的工具，以及独立收藏的盖印结果。已建档章的预览图附在原件下。",
    "axis": "先区分工具与独立印迹，工具按成印方式判定。",
    "details": [
      {
        "id": "seal.postmark",
        "name": "邮戳印迹",
        "definition": "单独收藏的邮政盖销或纪念戳印迹。"
      },
      {
        "id": "seal.imprint",
        "name": "普通印迹",
        "definition": "独立收录的其他平面盖印，如旅行集章。"
      },
      {
        "id": "seal.wax",
        "name": "火漆章",
        "definition": "用于压出蜡面纹样的章头或整章。"
      },
      {
        "id": "seal.emboss",
        "name": "凹凸压印章",
        "definition": "依靠挤压产生凹凸纹路的压印器。"
      },
      {
        "id": "seal.roller",
        "name": "滚轮章",
        "definition": "滚动形成连续印迹，含日期滚印。"
      },
      {
        "id": "seal.dial",
        "name": "调节章",
        "definition": "使用拨轮、转带等切换印面，含常见日期章。"
      },
      {
        "id": "seal.compose",
        "name": "拼组章",
        "definition": "同次盖印需要排列组合字粒或模块。"
      },
      {
        "id": "seal.fixed",
        "name": "固定图案章",
        "definition": "按压形成固定图案。"
      }
    ]
  },
  {
    "id": "note",
    "name": "便签",
    "scope": "以随手记录或临时标记为核心的小纸片。整本或单张不改变类型。",
    "axis": "先分临时索引与书写，再按粘附方式。",
    "details": [
      {
        "id": "note.flag",
        "name": "索引便签",
        "definition": "可移动的临时页面旗标，主要用于定位。"
      },
      {
        "id": "note.partial",
        "name": "局部背胶便签",
        "definition": "局部带可移胶的书写便签，如顶部胶条便利贴。"
      },
      {
        "id": "note.full",
        "name": "全背胶便签",
        "definition": "背面主体覆盖可移胶，供书写留言。"
      },
      {
        "id": "note.static",
        "name": "静电便签",
        "definition": "利用静电吸附的书写便签。"
      },
      {
        "id": "note.loose",
        "name": "无胶便签",
        "definition": "无粘附结构的小张记录纸。"
      }
    ]
  },
  {
    "id": "paper",
    "name": "纸张",
    "scope": "作为整张书写、印刷、铺底、包装或制作材料使用的纸。已独立裁出的拼贴元素归剪贴纸品。",
    "axis": "按原始设计用途，专用版式优先于通用纸材。",
    "details": [
      {
        "id": "paper.letter",
        "name": "信纸",
        "definition": "供书信书写的纸页，含信笺。"
      },
      {
        "id": "paper.calendar",
        "name": "日历页",
        "definition": "主要呈现日历信息的独立页。"
      },
      {
        "id": "paper.planner",
        "name": "计划内页",
        "definition": "有年、月、周、日安排或时间规划结构。"
      },
      {
        "id": "paper.form",
        "name": "专题记录页",
        "definition": "账目、读书、习惯、旅行等有专用字段的记录页。"
      },
      {
        "id": "paper.refill",
        "name": "通用书写内页",
        "definition": "供装订或替换的通用记录页，含空白活页。"
      },
      {
        "id": "paper.wrap",
        "name": "包装纸",
        "definition": "专为包裹、包书或包装设计的整张纸材。"
      },
      {
        "id": "paper.cut",
        "name": "剪贴素材纸",
        "definition": "整张印有多个供裁取的图案或字条。"
      },
      {
        "id": "paper.background",
        "name": "背景纸",
        "definition": "专为铺底、衬垫或整体装饰设计。"
      },
      {
        "id": "paper.basic",
        "name": "通用纸材",
        "definition": "其余通用书写、绘画或手工用纸。"
      }
    ]
  },
  {
    "id": "card",
    "name": "卡片",
    "scope": "有独立卡面、作为一件完整物品收藏或传递的卡片。邮资和通邮用品、真实票证优先归专类。",
    "axis": "按卡片的主要发行目的。",
    "details": [
      {
        "id": "card.greeting",
        "name": "贺卡与寄语卡",
        "definition": "用于祝贺、致谢或传递寄语，按明信片发行的归邮品。"
      },
      {
        "id": "card.business",
        "name": "名片",
        "definition": "用于交换个人、店铺或机构联系信息。"
      },
      {
        "id": "card.invitation",
        "name": "邀请卡",
        "definition": "用于邀请参与活动，直接作为核验入场凭据时归票证。"
      },
      {
        "id": "card.bookmark",
        "name": "书签卡",
        "definition": "以夹页定位、标记阅读位置为主要设计目的，无粘贴结构。"
      },
      {
        "id": "card.collect",
        "name": "收藏卡",
        "definition": "按系列或独立商品发行供收藏，含偶像小卡、角色卡。"
      },
      {
        "id": "card.journal",
        "name": "手帐拼贴卡",
        "definition": "专为手帐版面提供独立卡面的标题卡、记录卡、衬卡。"
      },
      {
        "id": "card.info",
        "name": "信息卡",
        "definition": "主要用于说明、知识提示、商品说明或信息展示。"
      },
      {
        "id": "card.art",
        "name": "欣赏卡",
        "definition": "单独欣赏的画片或艺术卡，不含上述特定用途。"
      }
    ]
  },
  {
    "id": "ticket",
    "name": "票据",
    "scope": "曾具有实际凭证、核验、交易或出票功能的物件及其电子版本。纯装饰仿票不归此类。",
    "axis": "按凭证的核心用途，撕剩的票根沿用原凭证类别。",
    "details": [
      {
        "id": "ticket.boarding",
        "name": "登机牌",
        "definition": "供登机或登乘核验的航空登机凭证。"
      },
      {
        "id": "ticket.flight",
        "name": "航空客票",
        "definition": "航空运输客票或行程单，不含登机牌。"
      },
      {
        "id": "ticket.transport",
        "name": "其他交通票",
        "definition": "车船票、地铁票、缆车票等非航空出行票。"
      },
      {
        "id": "ticket.admission",
        "name": "入场票",
        "definition": "景点、演出、展览、电影等入场凭证。"
      },
      {
        "id": "ticket.voucher",
        "name": "优惠及兑换券",
        "definition": "用于折扣、兑换、抵用或领取权益。"
      },
      {
        "id": "ticket.queue",
        "name": "排号票",
        "definition": "用于排队、取号或分配服务顺序。"
      },
      {
        "id": "ticket.invoice",
        "name": "发票",
        "definition": "以开票或税务凭证身份签发。"
      },
      {
        "id": "ticket.receipt",
        "name": "收据与小票",
        "definition": "记录付款或购物明细，含购物小票。"
      },
      {
        "id": "ticket.credential",
        "name": "证件与通行证",
        "definition": "用于身份、资格、会员或持续通行核验。"
      },
      {
        "id": "ticket.order",
        "name": "订单与服务单",
        "definition": "订单、寄件单、预约单等服务记录。"
      }
    ]
  },
  {
    "id": "postal",
    "name": "邮品",
    "scope": "邮资凭证、通邮信物以及独立收藏的封套。单独盖印的邮戳归印迹。",
    "axis": "按完整物件的形制，保留附着邮票和邮戳的整体关系。",
    "details": [
      {
        "id": "postal.postage",
        "name": "邮票",
        "definition": "单独收藏的邮资票，邮资机签条另列。"
      },
      {
        "id": "postal.meter",
        "name": "邮资机签条",
        "definition": "收寄时即时打印并单独收藏的邮资机签条。"
      },
      {
        "id": "postal.postcard",
        "name": "明信片",
        "definition": "按可直接寄递的明信片发行或设计，含邮资明信片。"
      },
      {
        "id": "postal.cover",
        "name": "实寄封与纪念封",
        "definition": "实寄封、首日封、邮资封等具有邮品身份的完整封件。"
      },
      {
        "id": "postal.envelope",
        "name": "普通信封",
        "definition": "未作为特定邮品收藏的通信信封。"
      },
      {
        "id": "postal.pocket",
        "name": "纸袋与收纳封套",
        "definition": "以收纳、包装为目的的袋、套或手帐口袋。"
      }
    ]
  },
  {
    "id": "photo",
    "name": "照片",
    "scope": "以摄影作品或个人影像本身为收藏对象。拍到一件物品作为其建档图时沿用物品类别。",
    "axis": "先认专用成品形制，再分普通相片与数字原片。",
    "details": [
      {
        "id": "photo.id",
        "name": "证件照",
        "definition": "按证件用途制作或裁切的标准照。"
      },
      {
        "id": "photo.strip",
        "name": "照片条",
        "definition": "照相亭等输出的连幅照片条。"
      },
      {
        "id": "photo.instant",
        "name": "即时成像照片",
        "definition": "真实即时成像相片。仿拍立得边框仅作样式。"
      },
      {
        "id": "photo.negative",
        "name": "底片与反转片",
        "definition": "以底片、正片或幻灯片为收录对象。"
      },
      {
        "id": "photo.print",
        "name": "普通冲印照片",
        "definition": "其余实体照片或其对应扫描件。"
      },
      {
        "id": "photo.digital",
        "name": "数字照片",
        "definition": "独立电子摄影作品，没有要登记的实体相片。"
      }
    ]
  },
  {
    "id": "ephemera",
    "name": "剪贴",
    "scope": "无背胶、作为独立拼贴元素收录的纸片。卡片、票证、整张纸等身份仍完整时优先归原类。",
    "axis": "先分商品成品与自行剪取，剪取物按原始来源。",
    "details": [
      {
        "id": "ephemera.tag",
        "name": "纸吊牌",
        "definition": "作为独立纸质吊牌、挂牌收录。"
      },
      {
        "id": "ephemera.doily",
        "name": "纸花垫与镂空纸饰",
        "definition": "以镂空装饰为主的纸垫、纸蕾丝等成品。"
      },
      {
        "id": "ephemera.piece",
        "name": "成品拼贴纸片",
        "definition": "购入的无胶独立纸片、模切片、仿票纸片、装饰纸条。"
      },
      {
        "id": "ephemera.press",
        "name": "报刊书页剪贴",
        "definition": "从报纸、书刊或杂志剪取。"
      },
      {
        "id": "ephemera.package",
        "name": "包装剪贴",
        "definition": "从包装或袋身剪取。"
      },
      {
        "id": "ephemera.sheet",
        "name": "素材纸剪贴",
        "definition": "从专用拼贴素材纸裁下的独立元素。"
      },
      {
        "id": "ephemera.handmade",
        "name": "自制纸饰",
        "definition": "手绘、折纸、手工剪制等自制纸饰，来源不属于前述剪贴。"
      }
    ]
  },
  {
    "id": "ornament",
    "name": "配件",
    "scope": "独立收录的实物配件。带专门背胶且按贴片使用的按贴纸归类。",
    "axis": "按物件结构识别，专用配件优先于原材料。",
    "details": [
      {
        "id": "ornament.clip",
        "name": "夹具",
        "definition": "回形针、长尾夹、书夹等夹持配件。"
      },
      {
        "id": "ornament.pin",
        "name": "徽章与别针",
        "definition": "胸针、徽章和装饰别针。"
      },
      {
        "id": "ornament.fastener",
        "name": "装订与连接件",
        "definition": "金属环、铆钉、鸡眼扣等连接件。"
      },
      {
        "id": "ornament.button",
        "name": "纽扣",
        "definition": "作为装饰或扣合的纽扣。"
      },
      {
        "id": "ornament.charm",
        "name": "挂件",
        "definition": "设计为悬挂的独立装饰件。"
      },
      {
        "id": "ornament.wax",
        "name": "火漆封蜡",
        "definition": "独立无背胶的成品蜡封。"
      },
      {
        "id": "ornament.botanic",
        "name": "植物标本",
        "definition": "压花、干花、叶片等真实植物材料。"
      },
      {
        "id": "ornament.lace",
        "name": "蕾丝与花边",
        "definition": "无胶织物花边、蕾丝带。"
      },
      {
        "id": "ornament.ribbon",
        "name": "丝带与织带",
        "definition": "其他无胶扁平织带。"
      },
      {
        "id": "ornament.thread",
        "name": "绳线",
        "definition": "线绳、麻绳、毛线等。"
      },
      {
        "id": "ornament.cloth",
        "name": "布片与布饰",
        "definition": "独立布片、无背胶布贴、织物装饰。"
      },
      {
        "id": "ornament.bead",
        "name": "珠片与小饰粒",
        "definition": "亮片、珠子、水钻等散装饰粒。"
      }
    ]
  },
  {
    "id": "graphic",
    "name": "图文",
    "scope": "单独入库且没有更明确实物身份的图文、电子设计或纹样。保留父件的处理预览不重复入库。",
    "axis": "按独立作品的结构，先版式、再文字、边框、背景、图形。",
    "details": [
      {
        "id": "graphic.layout",
        "name": "版式与页面",
        "definition": "整体图文版面、电子模板、界面截图。截图中有明确票据等对象时按对象归类。"
      },
      {
        "id": "graphic.signature",
        "name": "签名",
        "definition": "单独收录的签名图样。"
      },
      {
        "id": "graphic.writing",
        "name": "文字与笔迹",
        "definition": "以可读字形或手写笔迹为主体。"
      },
      {
        "id": "graphic.frame",
        "name": "边框与角饰",
        "definition": "用于包围、框选或装饰角落的图形。"
      },
      {
        "id": "graphic.divider",
        "name": "分隔线与条饰",
        "definition": "独立的线性分隔或边饰图形。"
      },
      {
        "id": "graphic.texture",
        "name": "材质纹理",
        "definition": "作为表面质感样本的纸纹、织物纹理、颗粒等。"
      },
      {
        "id": "graphic.repeat",
        "name": "循环纹样",
        "definition": "为无缝重复而设计的独立装饰图案，材质样本优先归纹理。"
      },
      {
        "id": "graphic.background",
        "name": "背景图",
        "definition": "不属于上述纹理及循环纹样的完整铺底画面。"
      },
      {
        "id": "graphic.illustration",
        "name": "插画与图形",
        "definition": "独立插画、图标、图案及其他图形。"
      }
    ]
  },
  {
    "id": "other",
    "name": "其他",
    "scope": "其余有明确身份的素材。信息不足时也使用此 ID，但须给出低置信度。",
    "axis": "没有具体类型，kindDetail 必须为 null。",
    "details": []
  }
];
export const materialTypes=Object.freeze(guide.map(c=>[c.id,c.name,c.details.map(d=>[d.id.split('.')[1],d.name])]));
export const materialKinds=Object.freeze(materialTypes.map(([id,label])=>[id,label]));
export const materialKindDetails=Object.freeze(materialTypes.flatMap(([kind,,details])=>details.map(([id,label])=>[`${kind}.${id}`,label,kind])));
export const materialRoles=Object.freeze([
  ['focal','主视觉'],['support','次级视觉'],['background','背景'],['information','信息承载'],
  ['marker','信息标记'],['connector','连接与分隔'],['accent','装饰点缀'],
  ['emphasis','强调突出'],['structure','结构组织'],['other','其他']
]);
export const contentCategories=Object.freeze([
  ['people','人物'],['animals','动物'],['plants','植物'],['nature','自然'],
  ['places','地点建筑'],['food','食物饮品'],['objects','日常物品'],['transport','交通工具'],
  ['culture','文化艺术'],['written','文字信息'],['abstract','抽象图形'],['none','无具体内容'],
  ['other','其他']
]);
export const layoutFits=Object.freeze([
  ['page.full','全页铺底'],['page.spread','跨页铺底'],
  ['local.background','局部背景'],['local.text','文字区域背景'],['local.photo','照片区域背景'],
  ['strip.horizontal','横向条带'],['strip.vertical','纵向条带'],['strip.edge','边缘延展'],
  ['point.center','中心摆放'],['point.corner','角落摆放'],['point.free','自由摆放'],
  ['frame.photo','照片承载'],['frame.text','文字承载'],['frame.content','内容框选'],
  ['repeat.tile','可重复'],['repeat.join','连续拼接'],['repeat.regular','规律排列'],
  ['overlay.stack','可叠放'],['overlay.transparent','半透明覆盖'],['overlay.subject','主体覆盖'],
  ['combine.split','可拆分'],['combine.join','可组合'],['combine.set','多件搭配'],
  ['other','其他']
]);
export const layoutFitGroups=Object.freeze([
  ['page','页面铺底',['page.full','page.spread']],
  ['local','局部铺底',['local.background','local.text','local.photo']],
  ['strip','条带延展',['strip.horizontal','strip.vertical','strip.edge']],
  ['point','单点摆放',['point.center','point.corner','point.free']],
  ['frame','框架承载',['frame.photo','frame.text','frame.content']],
  ['repeat','重复平铺',['repeat.tile','repeat.join','repeat.regular']],
  ['overlay','叠加覆盖',['overlay.stack','overlay.transparent','overlay.subject']],
  ['combine','自由组合',['combine.split','combine.join','combine.set']],
  ['other','其他',['other']]
]);
export const tagGroups=Object.freeze([
  ['contentTags','内容标签'],['themeTags','主题与场景'],['styleTags','风格表现'],
  ['colorTags','色彩标签'],['materialTags','材质与质感'],['moodTags','情绪与氛围'],['tags','其他标签']
]);
export const materialKindName=id=>materialKinds.find(([value])=>value===id)?.[1]||id;
export const materialRoleName=id=>materialRoles.find(([value])=>value===id)?.[1]||id;
export const isMaterialKind=id=>materialKinds.some(([value])=>value===id);
export const isMaterialKindDetail=(id,kind)=>materialKindDetails.some(([value,,parent])=>value===id&&(!kind||parent===kind));
export const isMaterialRole=id=>materialRoles.some(([value])=>value===id);
export const isContentCategory=id=>contentCategories.some(([value])=>value===id);
export const isLayoutFit=id=>layoutFits.some(([value])=>value===id)||layoutFitGroups.some(([value])=>value===id);
export const materialKindGroups=Object.freeze(materialTypes.map(([id,label])=>({label,options:[[id,label]]})));
export const materialRoleGroups=Object.freeze([{label:'画面作用',options:materialRoles}]);
