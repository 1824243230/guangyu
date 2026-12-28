# 光屿的日夜封面

使用内置 ImageGen 生成两张 2172 × 724 的原创插画，再转换成 WebP。人物头像 `web/assets/avatar.webp` 从日间封面裁出。应用图标用 SVG 绘制，源文件为 `web/assets/mark.svg`，Android 位图为 `web/assets/icon.png`。

相册里的 AI 示例图和对应的生成提示词分别见[人像](portraits-prompts.md)与[风光](scenery-prompts.md)。

## 日间 · 海边晴空

文件为 `web/assets/hero.webp`。

```text
Create an ORIGINAL ultra-wide 3:1 cinematic panoramic horizontal key visual for a gorgeous Japanese anime photography app. Art only, NO TYPE, NO LETTERS, NO WATERMARK, no panels, no UI. Summer at a seaside railway town in Japan. Beautiful, lively, atmospheric frame from a top-budget hand-drawn Japanese animated film with incredible finely painted environment art. Looking back over her shoulder with a small gentle smile, a single charming young adult female travel photographer with vivid ocean blue eyes, windswept dark navy short bob-length hair, a tiny simple gold X hairclip, white short-sleeved blouse with sailor style blue trim, bright cornflower blue neck scarf and black camera strap, holding an intricately drawn retro silver-and-black compact camera with big lens in both hands at her collar. Place her close on the RIGHT THIRD at x=72% of the composition, medium closeup view from upper chest, eyes near y=39%, camera near y=65%. Her head and camera must remain well inside the picture so that we can crop to a narrower panorama, not cut off. Sky breeze and thin blue fluttering scarf ends flying out to the RIGHT. Vibrant cerulean-blue sky with giant sunlit billowing white cumulus clouds, tiny distant white seabirds, clean turquoise sparkling pacific ocean, soft distant silhouette of a green peninsula. Far RIGHT EDGE has detailed coastal hillside town sloping into the sea with a few poles and wires. The LEFT HALF is very spacious, pale bright airy low contrast soft light pastel cool blue and creamy white sky and luminous clouds, gentle hazy pale water low on horizon on left, very open, very bright with lots of white negative space there for adding a dark title later. No elements in the extreme foreground on left. Star-like pinpricks of light glint on the water. Lovely delicate ink lines, beautiful art direction, soft azure sahdow and light, blue and white high key palette, a sense of adventure, youthful and peaceful, airy, premium illustration. NO TEXT present at all. Landscape ultrawide.
```

## 夜间 · 花火大会

文件为 `web/assets/night.webp`。生成时用日间封面作为人物与构图参考。

```text
Create a new matching cinematic wide anime key visual for an anime photography portfolio app. Treat the provided photo as a character and composition reference only. Render a completely DIFFERENT scene and pose. Reproduce the beautiful animation movie quality and attention to detail of the original. Same very wide 3:1 horizontal panoramic aspect. Keep the character's head at x=72%, eyes at y=39%, camera near y=65%, leave the left half free of any distractions for UI to be added later. Same original young adult travel photographer with dark navy short windswept bob hair, a tiny gold crossed hairpin and bright blue eyes. This time it is night at a magical Japanese summer fireworks festival seen from a high hill terrace, the sea far below alive with reflections of light. Saturated deep ultramarine starry sky with a large glowing golden pink firework burst behind the girl in the distance to her right. We see her looking up in wonder at the sky, turned away from us, cropped from mid torso up. Holding a little silver retro camera, wearing a lovely dark blue festival yukata with delicate white floral motifs and a white and gold flower hairpiece. Backlit gold and magenta and blue rim light, shimmering and glowing strands of hair in the wind. A bokeh of red paper lanterns on the very right. It is very important to keep LEFT HALF dark rich indigo and navy, just few tiny white stardust and distant scattered soft bokeh lights in the far distance, lots of quiet open deep blue negative space for adding a title later on the left. A polished romantic scene. No text, no marks, no letters, no borders, NO UI whatsoever, full bleed.
```


## 1.1 新增主题

两张图均使用内置 ImageGen 生成。日间封面作为同一角色及构图的参考，生成的 2172 × 724 插画以 WebP 存在安装包中。花瓣、星轨与流星等特效由 `web/effects.js` 在本地绘制。

### 樱花物语

文件为 `web/assets/sakura.webp`。

```text
Generate a new original ultrawide panorama in exactly the 3:1 aspect ratio of the provided composition reference, the SAME hand-drawn character and lovely animated Japanese film painting style, COMPLETELY DIFFERENT pose, scene, clothes, lighting and colors. A premium anime illustration banner, no text, no UI, no frames, no letters or numbers, full bleed. Retain the same medium-close shot with the young adult Japanese travel photographer occupying the right third of the canvas, face at 73% from left and eyes at 38% from top. A charming young woman with short windswept deep navy bob cut, vivid blue eyes and one tiny crossed gold hairpin; both hands gently holding a retro silver analog camera visible in full at her chest, at 66% from left. The LEFT HALF must be open, calm, visually quiet negative space to overlay a title later. Cherry blossom story. It is a beautiful warm spring morning, an airy portrait of her strolling next to a little Japanese river and bridge underneath pastel pink sakura trees, bathed in peachy backlight. She wears a delicate blush pink traditional Japanese kimono with finely painted tiny white sakura motifs, spring pink cord, tiny floral hairpiece, rosy cheeks. Her head gently tilted and she smiles sweetly with her eyes open looking towards us. Masses of richly detailed fluffy pink cherry blossoms on branches frame the top RIGHT and far right and a few petals floating through the air in breeze. Breathtaking pale PINK and WHITE palette with pink luminous bokeh, creamy white glimmers, touches of pale aqua water. LEFT HALF remains extremely light, airy, low contrast and mostly creamy off-white blushing sky with pink haze, faint distant sakura tree line low on horizon. Avoid clutter on left. Very finely inked character detail, excellent anatomy of hands and realistic camera, lush painterly background, magical, delicate, professional art direction, very wide landscape anime illustration.
```

### 星海幻想

文件为 `web/assets/galaxy.webp`。

```text
Generate a new original ultrawide panorama in exactly the 3:1 aspect ratio of the provided composition reference, the SAME hand-drawn character and lovely animated Japanese film painting style, COMPLETELY DIFFERENT pose, scene, clothes, lighting and colors. A premium anime illustration banner, no text, no UI, no frames, no letters or numbers, full bleed. Retain the same medium-close shot with the young adult Japanese travel photographer occupying the right third of the canvas, face at 73% from left and eyes at 38% from top. A charming young woman with short windswept deep navy bob cut, vivid blue eyes and one tiny crossed gold hairpin; both hands gently holding a retro silver analog camera visible in full at her chest, at 66% from left. The LEFT HALF must be open, calm, visually quiet negative space to overlay a title later. Star ocean fantasy. A dark deep indigo luminous sky at night, high in a Japanese mountain observatory. She is in three quarter profile looking up left in wonder, a soft smile, dressed in a pearl white and lavender futuristic hooded soft jacket with a tiny glowing cyan trim, a silver star charm, cyan rim light in her hair and lavender glow. A gorgeous star-dusted Milky Way and a distant lavender ringed planet arc above mountain layers with a few little blue lights in the valley and a dome telescope observatory far right. A few slender cyan and periwinkle curved star trails lit like long exposure against blue sky. Intense cobalt, violet and icy cyan palette. Quiet dark navy gradient, few tiny scattered white stars and faint stardust on left half (no bright objects on left); radiant behind her on right. Deep space magic. Very finely inked character detail, excellent anatomy of hands and realistic camera, lush painterly background, magical, delicate, professional art direction, very wide landscape anime illustration.
```


## 1.4 新增摄影主题

内置 ImageGen 以原有夏日摄影师为形象参考。通用提示词如下，生成时分别在后面追加对应场景描述。

Generate one new premium Japanese anime illustration for an offline photography app. Same very wide panoramic 3:1 aspect, character and framing as reference. Use different pose, scenery, clothes and colors. Same original adult travel photographer with a short navy bob, crossed golden hairpin, and blue eyes on the RIGHT third, her eyes at 72% from left and 37% from top, silver retro camera visible in both hands at chest level. Medium closeup. Generous quiet negative space in the left half for UI added later. Hand inked details and gorgeous painterly environment. Edge to edge art only, NO typography, logos, letters, borders, UI or watermark. 

- `web/assets/snow.webp` — Winter in Hokkaido. Wearing a fluffy powder blue scarf and a warm white wool coat, smiling towards viewer. Polar blue and pearl white snow, softly lit distant town, conifers with snowy roofs only at far right. Very light airy left side.

- `web/assets/maple.webp` — Autumn in Kyoto. Wearing rust gold and ivory kimono with red obi and maple hair ornament, looking up to the left. Backlit Japanese maples and traditional wooden veranda to the far right. A pale warm cream lake with very distant delicate foothills and soft ochre haze on left.

- `web/assets/neon.webp` — A rainy night above Tokyo, candid shot of her gazing at the skyline, wearing stylish translucent hooded purple rain jacket with brilliant cyan and magenta rim light, glistening droplets, bokeh of the nocturnal city on the right. Dark navy blue and violet left field with few distant dots of light.

- `web/assets/film.webp` — A nostalgic sunlit railway platform at golden hour. She has an olive baker boy hat, ivory blouse, leather camera strap, ochre satchel, smiling wistfully facing the viewer. Delicate analog grain, halation, soft amber light, desaturated greens, warm dark teak wood and departing retro green train on right, bright creamy vanilla sky haze with distant muted silhouettes on left.

## 1.4.2 分层动画

八幅封面继续使用原来的本地 WebP 插画。首页在绘制时以 2172 × 724 为基准，按 CSS 的背景裁切位置对齐。人物路径采用右侧 972 × 724 区域的局部坐标。改插画时需要同时核对以下文件。

- `head.js`、`torso.js`、`grip.js` 分别描述头部、服装、相机与手臂的轮廓。`stage.js` 处理遮挡和补色，并控制肩颈、双手和飘带的动作。
- `portrait.js` 绘制眼睑与镜头光斑。`breeze.js` 绘制发丝、挂饰与衣服反光。眼睛、发饰跟随头部，镜头高光跟随双手。
- `effects.js` 负责环境、近景、点按互动和动画暂停。省电模式减少粒子数量、帧率和画布分辨率。自定义封面不载入人物分层。

背景补色利用同一幅画的邻近景物和衣料。修改摆幅或轮廓时，请同时查看人物向两侧摆动和举起相机的画面，尤其检查下颌、头发、肩颈、袖口和飘带边缘。

## 1.4.3 取景动作和表情

`stage.js` 按点按后的秒数驱动肩颈、头部、相机、食指和表情。八套主题各自标定了取景器位置、机身倾角和低头幅度。取景时先用头部变换求出眼睛的位置，再让取景器沿弧线靠过去。对焦到曝光期间会暂时收住呼吸和摆动。拍完先抬头，双手稍后回落。

- `portrait.js` 中的 `finder` 为取景器中心和调平角度。`gaze` 限制双眼视线移动的范围。眼睛和 `smile.js` 的嘴角、脸颊在相机后方绘制。`breeze.js` 让发丝从举起的相机背后经过。
- `shutter.js` 在相机的坐标系内绘制指节和快门键。食指先半按，约 1.06 秒时按到底。镜头和脸颊的短暂反光共用曝光时刻。
- `costume.js` 在初始化时补齐双臂原先遮住的衣襟。`arms.js` 根据袖口和手肘的相对位置绘制前臂，用同一件衣服的面料衔接画面下沿。

调整插画后，可用 `node --test tests/hero.test.mjs` 检查取景位置、停稳与复位，以及合成画面的眼睑、手指、镜头反光和微笑。用 `node scripts/motion-preview.mjs` 录制平板预览，加 `--phone` 录制手机预览。

## 1.4.4 半身构图与手臂

- `stage.js` 保留原始插画的局部坐标，向下延伸到 y=1301。`effects.js` 根据封面实际可见的高度确定人物比例。横屏、分屏和竖屏分别计算位置。关闭动效时只在载入和尺寸变化时绘制静止画面。
- `wrists.js` 标注手腕中心、半宽、自然角度及裁切线。`arms.js` 以肩点和握机手腕为约束，按固定的上臂和前臂长度求解两边的肘部，再投影到画面。远侧上臂画在躯干后面，近侧上臂、前臂和握机双手依次覆盖。衣袖和肤色根据每幅插画单独配色。
- `waist.js` 延续衣襟、腰封、裙摆和背包，`panorama.js` 用原场景的未遮挡部分及手绘轮廓补全天空、地面和栏杆。部分补画区域带有柔焦。
- 调整人物后运行 `node scripts/portrait-posters.mjs`，生成 `web/assets/posters/` 下的八张静止帧，供主题列表、背景预览和名片使用。运行 `node scripts/motion-preview.mjs --detail` 录制三套半身动作的同步预览。上述脚本仅在制作阶段使用，安装包内的动画与插画均可离线显示。

## 1.4.5 拍摄节奏和表情

构思举机动作时参考了[《玉响》的摄影片段](https://tenor.com/view/take-a-photo-at-position-we-ready-ready-fu-gif-17263667712332410885)中约 2.0 至 2.4 秒的前倾和斜握调平。放下相机时参考了[《前桥魔女》的拍摄片段](https://tenor.com/view/yuina-akagi-maebashi-witches-anime-camera-caught-gif-16165939034649303450)中约 1.3 至 2.4 秒睁眼、看人、移开机身的先后关系。片段仅供观察动作。安装包和预览均使用光屿自己的角色与场景，没有收录外部影片的画面或音频。

- `stage.js` 分别控制重心、低头、举机、手腕角度、手肘收拢与衣物摆动。在中间姿势延续运动速度，在换向和停稳处减速。快门时刻固定为轻点后 1.055 秒。取景结束后手仍留在原位置，头先离开机身。头发、背带和领巾在肩部之后回稳。
- `arms.js` 给握机侧和托镜头侧的肘部安排了约 74 毫秒的时差。两只手都保持与相机接触，肘部同时受肩、腕和臂长限制。
- `portrait.js` 让虹膜和眼神光一起移动。`smile.js` 分别绘制扬起嘴角和轻启嘴唇的过程。第一次拍完会弯眼笑，下一次会歪头眨一只眼。触发次数仅在当前封面上计数，切换主题后重置。
- `node scripts/motion-preview.mjs --detail` 生成 8 秒无声特写，前后各 4 秒演示两种收尾。各次演示分别从第 0.66 秒与第 4.66 秒开始举机。

## 1.4.6 半身比例与动作衔接

- 在 `stage.js` 中以颈部为中心调整头部，按八幅插画的视角分别保留原尺寸的 87.5% 至 95.5%。手指、手掌和相机作为一个整体保留原尺寸的 91% 至 94%。取景时先确定眼睛的位置，再对齐取景器。半身构图多露出一部分腰线。
- 在 `arms.js` 中统一两侧上臂的长度和两侧前臂的长度。屈肘幅度与透视决定画面上看见的长短。调整肩点、肘部轮廓、前臂和袖口的收窄幅度，在 `waist.js` 中衔接上衣和腰线。
- 重心、下巴、手腕、相机、衣服和头发等各有一条运动曲线。每隔 100 毫秒设置控制点，用三次 B 样条逐帧计算姿势，保持位置、速度和加速度连续。取景时机身停稳，拍完后先抬眼再放下相机，点头和眨眼分开控制。
- 衣袖上的图案随手臂弯曲连续延伸，袖扣使用缓存。缩小显示时预先过滤高分辨率图层，减轻发丝和细线的闪动。主题列表和名片使用同一套新比例生成的静态图。

## 1.4.7 肩线和双臂遮挡

- `arms.js` 分别标注八件衣服的肩关节、袖山顶点和远侧领口连接点。肩关节会向前和向上移动，袖山固定在衣身的缝合处。绘制时先把缝合处从衣身坐标变换到上臂坐标，再沿肩部外缘画到肘部。远侧袖子伸入领口后方，抬臂时保留重叠。
- `stage.js` 按镜头朝向和衣服厚度分别调整待机的握机位置。取景位置仍由眼睛确定。樱花物语和旧日胶片的背带从近侧衣袖下方穿过。雪国初恋的肘部略向外打开，留出厚袖的空间。
- 短袖将裸露的上臂限制在袖口附近及以下，袖口条纹随上臂转动。长袖的前后两段在肘部使用相同的弯曲半径，内侧轮廓逐渐淡入褶皱。浴衣额外保留垂坠的袖摆。
- [八套主题肩臂对比](../dist/preview/shoulders.jpg)使用同一待机时刻。每组左侧为 1.4.6，右侧为 1.4.7。

## 1.4.8 颈肩衔接与动作插画

- 在 `torso.js` 中分别沿水手领、浴衣、外套、针织衫、蕾丝领裁出领口，保留冬装的围巾。移除旧版衣身上的固定颈部和单色补片。
- `neck.js` 将下颌和耳后两个点从头部变换到衣身坐标，按八幅画的视角分别设置颈前、颈后到领口的弧线。在后侧衣袖和衣身之间绘制皮肤，随后用衣领和头发遮住两端。描边、反光、下颌和发梢的投影随姿势变化。夏日和樱花的远侧肩线同步放低。
- `poses-solo.js`、`poses-scene.js` 各提供 30 组现场指导。`poses-classic.js` 保留 16 张原卡的名称和编号，补充口令并更新 8 张动作图。68 张插画由 `pose-art.js` 用本地 SVG 绘制。每个人物独立标出头、髋、肘、手、膝和脚的位置，配合面向、头部倾角、表情和前后景道具。列表按需加载缩略图，详情使用矢量图，可水平镜像。
- [夏日与樱花近景](../dist/preview/neck-detail.jpg)和[八套主题对照](../dist/preview/necklines.jpg)在同一待机时刻绘制，每组左为 1.4.7，右为 1.4.8。运行 `node scripts/preview-guides.mjs` 可用同一套动作数据生成[60 组动作与口令](../dist/preview/pose-library.jpg)。

## 1.4.9 服装轮廓和取景姿态

[八套主题对比](../dist/preview/silhouettes.jpg)在相同时间、相同画幅下绘制，左侧为 1.4.8，右侧为 1.4.9。两版使用相同的面部比例、手掌和相机尺寸。两次按快门的动作可在[半身预览](../dist/preview/themes-detail.mp4)中查看。

- `waist.js` 为每件衣服分别绘制从肩膀、侧腰到下摆的曲线。领口附近保留原画，上衣和下摆共用两侧轮廓。调整外套拉链、扣子和背带的位置，按新尺寸重画腰带结的折面、包盖、提手和缝边。夏日的飘带、冬装的围巾仍可独立摆动。
- `arms.js` 将肩关节和袖山向衣领方向收拢，缩小袖口、肘部和上臂的横截面，调整托镜头一侧的肘部方向。握机的手腕仍由原图上的手掌锚点决定。
- `stage.js` 让待机姿势略向前倾。举机初段肩膀稍慢于相机，快门按下时目镜稳定贴近眼睛。相机离开脸部后，肩膀随抬眼轻轻回升，再回到呼吸动作。两次快门保留各自的表情和动作节奏。
- 重新生成了八张静态封面，主题选择器、名片和背景设置沿用与首页相同的服装轮廓。
