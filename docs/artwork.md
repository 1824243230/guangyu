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

