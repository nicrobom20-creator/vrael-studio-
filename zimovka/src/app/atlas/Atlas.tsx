import { SLIDES, idx } from "@/z/slides";
import { topics, papers } from "./evidence";
import Experiment from "./Experiment";
import "./atlas.css";

export default function Atlas({ en = false }: { en?: boolean }) {
  const chapters = topics(en);
  return <main className="atlas" lang={en ? "en" : "ru"}>
    <header>
      <div className="wrap">
        <nav>
          <a href="/">← {en ? "3D presentation (RU)" : "3D-презентация"}</a>
          <a href={en ? "/atlas/" : "/atlas/en/"} hrefLang={en ? "ru" : "en"}>{en ? "Русский" : "English"} →</a>
        </nav>
        <figure>
          <img src="/specimens/specimens.png" width="1100" height="660" alt={en ? "Great tit and oak acorn" : "Большая синица и жёлудь дуба"} />
          <figcaption>{en ? "Great tit" : "Большая синица"} · <i>Parus major</i></figcaption>
        </figure>
        <p className="eyebrow">{en ? "Field guide  /  Winter ecology" : "Научный атлас  /  Экология зимы"}</p>
        <h1>{en ? "Animals in winter" : "Зимовка животных"}</h1>
        <p className="intro">{en ? "How do animals balance the energy they spend with the food they can find? Six examples show why winter strategies can overlap." : "Как животные восполняют затраты энергии, когда пищи мало? Шесть примеров показывают, как разные способы зимовки сочетаются друг с другом."}</p>
      </div>
    </header>
    <div className="wrap columns">
      <nav aria-label={en ? "Species" : "Животные"}>
        {chapters.map((c, i) => <a key={c.slide} href={"#" + c.slide}><span>0{i + 1}</span>{c.name}</a>)}
      </nav>
      <div>
        {chapters.map((c, i) => <article id={c.slide} key={c.slide}>
          <div className="eyebrow">0{i + 1}  /  {c.name}</div>
          <i lang="la">{c.latin}</i>
          <h2>{c.title}</h2>
          <p>{c.finding}</p>
          <blockquote>{c.caveat}</blockquote>
          {c.slide === "suslik" && <Experiment en={en} />}
          <h3>{en ? "Sources" : "Источники"}</h3>
          {c.refs.map(key => {
            const [author, title, link] = papers[key];
            const doi = link.startsWith("10.");
            return <a className="citation" key={key} href={doi ? "https://doi.org/" + link : link} lang="en" target="_blank" rel="noopener noreferrer">
              <strong>{author} →</strong>
              <span>{title}</span>
              {doi && <span>DOI {link}</span>}
            </a>;
          })}
          <a className="toSlide" href={"/#" + (idx(c.slide) + 1)}>→ {en ? "3D slide (RU)" : "Слайд"} {idx(c.slide) + 1} · {SLIDES[idx(c.slide)].label}</a>
        </article>)}
        <footer>
          <h3>{en ? "About the project" : "О проекте"}</h3>
          <p>{en ? "An educational synthesis of published findings. The team did not collect the measurements. Names in the 3D presentation credit the presenters." : "Учебный проект по опубликованным материалам. Команда не проводила собственных измерений. Имена в 3D-презентации указаны по ролям докладчиков."}</p>
          <details>
            <summary>{en ? "3D assets and textures" : "3D-модели и текстуры"}</summary>
            <p>Poly Haven (CC0) · snowy_forest_path_01, snow_02, pine_bark, forest_leaves_02, excavated_soil_wall, fir_sapling, tree_stump_01, pine_roots, dead_tree_trunk, rock_moss_set_02.</p>
            <p>{en ? "Stork" : "Аист"} · three.js / ro.me. {en ? "Earth" : "Земля"} · NASA / three.js. {en ? "Other animals and den" : "Другие животные и берлога"} · {en ? "project models" : "модели проекта"} (Blender).</p>
          </details>
        </footer>
      </div>
    </div>
  </main>;
}
