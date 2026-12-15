# «Зимовка животных» — живая 3D-презентация (23 слайда, 6 частей)

Локально: `npm run dev` → http://localhost:3456 (порт в команде: `npx next dev -p 3456`).
Параметры URL: `?tier=low|high` (качество), `?reduced=1` (без пролётов), `?p=0.72` (прыжок к месту), `?capture=1` (покадровый рендер для записи).
Управление: колесо/свайп, ↓/↑, PageDown/PageUp, Пробел, Home/End, точки-главы справа, M — звук.

## Источники ассетов (всё CC0, без регистрации)
- Poly Haven HDRI: snowy_forest_path_01 (фон, спроецирован на землю; env-освещение 1K HDR)
- Poly Haven текстуры: snow_02, pine_bark, forest_leaves_02, excavated_soil_wall (WebP 1K)
- Poly Haven модели: fir_sapling, tree_stump_01, pine_roots, dead_tree_trunk (упрощены, WebP, meshopt через gltf-transform)
- Ёж: модель из Blender 5.3 (Geometry Nodes: subsurf-тело + ~17 000 игл, цвет игл — vertex colors; GLB+Draco, лёгкая версия ~6 000 игл для телефона; запасной процедурный ёж в коде). Процедурно (код): снежинка-дендрит, гнездо из листьев и травы, частицы снега, слои почвы (шейдер), холм берлоги.

## Презентация v3
Навигация: ←/→, PageUp/PageDown, Пробел, Home/End, цифры 1–6 (части), N — заметки докладчика. На слайдах-вопросах первое нажатие показывает ответ. URL: `?g=12` (слайд), `?reveal=1`.
Звери (суслик, медведица, медвежата, белка, лиса, заяц-беляк, синица): процедурные SDF-модели → marching cubes → Blender 5.3 (vertex colors, Draco), мех оболочками (shell fur) в шейдере. Берлога: Blender booleans, почва шейдером (слои, камни, корешки) + корни Poly Haven pine_roots (CC0).
Глобус: текстура Земли из примеров three.js (данные NASA Blue Marble), аист stork.glb из примеров three.js (лицензия MIT репозитория three.js).

## Факты
Только из /workspace/zimovka/content.md (Wildlife Online; BBC Autumnwatch; Barnes 1989; Carey et al. 2003).
