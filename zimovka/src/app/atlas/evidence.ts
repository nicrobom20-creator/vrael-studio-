export const papers = {
  physiology: ["Carey, Andrews & Martin · Physiological Reviews, 2003", "Mammalian Hibernation: Cellular and Molecular Responses to Depressed Metabolism and Low Temperature", "10.1152/physrev.00008.2003"],
  hedgehog: ["Wildlife Online", "European Hedgehog Hibernation", "https://www.wildlifeonline.me.uk/animals/article/european-hedgehog-hibernation"],
  squirrel: ["Barnes · Science, 1989", "Freeze Avoidance in a Mammal: Body Temperatures Below 0°C in an Arctic Hibernator", "10.1126/science.2740905"],
  bear: ["Evans et al. · Frontiers in Zoology, 2016", "Drivers of hibernation in the brown bear", "10.1186/s12983-016-0140-6"],
  blackBear: ["Tøien et al. · Science, 2011", "Hibernation in Black Bears: Independence of Metabolic Suppression from Body Temperature", "10.1126/science.1199435"],
  seeds: ["Vander Wall · Philosophical Transactions B, 2010", "How plants manipulate the scatter-hoarding behaviour of seed-dispersing animals", "10.1098/rstb.2009.0205"],
  stork: ["Flack et al. · Science Advances, 2016", "Costs of migratory decisions: A comparison across eight white stork populations", "10.1126/sciadv.1500931"],
  bird: ["Cornell Lab of Ornithology · Living Bird, 2018", "How Do Birds Survive the Winter?", "https://www.allaboutbirds.org/news/how-do-birds-survive-the-winter/"],
} as const;

type Topic = {
  slide: string;
  name: string;
  latin: string;
  title: string;
  finding: string;
  caveat: string;
  refs: (keyof typeof papers)[];
};

export function topics(en: boolean): Topic[] {
  return [
    {
      slide: "vitals", latin: "Erinaceus europaeus",
      name: en ? "European hedgehog" : "Обыкновенный ёж",
      title: en ? "How slow can a heart beat?" : "Как редко может биться сердце?",
      finding: en
        ? "An active hedgehog’s heart beats about 190–280 times per minute. During torpor, the reported average is close to 14. Breathing can pause between bouts. Periods of torpor alternate with brief returns to a higher body temperature."
        : "У активного ежа сердце бьётся примерно 190–280 раз в минуту. В оцепенении средняя частота близка к 14 ударам. Между сериями вдохов бывают паузы. Периоды оцепенения чередуются с короткими возвращениями к высокой температуре тела.",
      caveat: en
        ? "The 3D pulse trace and thermal colours are illustrations. The numbers are rounded examples from a secondary source, not a recording of one animal."
        : "Пульс и тепловая окраска в 3D смоделированы. Числа округлены по обзорному материалу. Они взяты из разных наблюдений и не описывают одну особь.",
      refs: ["hedgehog", "physiology"],
    },
    {
      slide: "suslik", latin: "Urocitellus parryii",
      name: en ? "Arctic ground squirrel" : "Арктический суслик",
      title: en ? "Can a mammal cool below zero?" : "Может ли тело остыть ниже нуля?",
      finding: en
        ? "Barnes recorded abdominal temperatures with implanted radio transmitters in ground squirrels in outdoor burrows. The mean February minima were −1.9 °C in the abdomen and −6 °C in the soil at burrow depth."
        : "Барнс измерял температуру в брюшной полости сусликов в уличных норах с помощью имплантированных радиопередатчиков. Средние минимумы за февраль составили −1,9 °C в брюшной полости и −6 °C в почве на глубине норы.",
      caveat: en
        ? "The lowest reported core temperature was −2.9 °C without freezing. This extreme differs from the mean minimum. Different parts of the body can have different temperatures."
        : "Самое низкое зарегистрированное значение достигало −2,9 °C без замерзания тканей. Этот отдельный экстремум отличается от среднего минимума. Разные части тела могут охлаждаться неодинаково.",
      refs: ["squirrel"],
    },
    {
      slide: "compare", latin: "Ursus arctos · Ursus americanus",
      name: en ? "Brown bear and American black bear" : "Бурый медведь и барибал",
      title: en ? "How much cooling does hibernation require?" : "Обязательно ли сильно остывать в спячке?",
      finding: en
        ? "In Sweden, researchers tracked brown bears’ body temperature, activity and heart rate as they entered and left their dens. Their bodies stayed above 30 °C. In a separate study, American black bears reduced metabolic rate to about 25% of normal despite modest cooling."
        : "В Швеции учёные отслеживали температуру тела, активность и пульс бурых медведей при переходе к спячке и выходе из неё. Температура тела оставалась выше 30 °C. В другом исследовании у барибалов при умеренном охлаждении интенсивность обмена снизилась примерно до 25 % обычного уровня.",
      caveat: en
        ? "These studies concern two different species. Temperature alone cannot tell us how much energy a bear saves."
        : "В работах изучали два разных вида. По одной температуре тела нельзя вычислить, сколько энергии сэкономил медведь.",
      refs: ["bear", "blackBear"],
    },
    {
      slide: "sprout", latin: "Sciuridae",
      name: en ? "Squirrels" : "Беличьи",
      title: en ? "What happens to a buried seed?" : "Что происходит с семенем в тайнике?",
      finding: en
        ? "Squirrels that bury seeds in many small caches can help plants spread. If a viable seed escapes retrieval, it may germinate away from the parent tree."
        : "Белки, которые разносят семена по небольшим тайникам, помогают растениям расселяться. Если жизнеспособное семя осталось в земле, оно может прорасти вдали от материнского дерева.",
      caveat: en
        ? "Other animals can raid caches. Counting unrecovered seeds alone cannot tell us how many seedlings survive."
        : "Тайники могут разорять другие животные. Чтобы оценить успех расселения, нужно проследить и за выживанием всходов.",
      refs: ["seeds"],
    },
    {
      slide: "migration", latin: "Ciconia ciconia",
      name: en ? "White stork" : "Белый аист",
      title: en ? "Do all white storks fly equally far?" : "Все ли аисты летят одинаково далеко?",
      finding: en
        ? "Flack and colleagues used GPS and acceleration data to compare young white storks from eight populations. The distances travelled and the activity costs of their journeys varied across populations."
        : "Флак и коллеги сравнили молодых белых аистов из восьми популяций по данным GPS и датчиков ускорения. И дальность перелёта, и затраты на движение различались между популяциями.",
      caveat: en
        ? "The globe shows schematic routes. A route cannot predict where every individual will winter."
        : "На глобусе показаны схематичные пути. По такой линии нельзя предсказать, где проведёт зиму конкретная птица.",
      refs: ["stork"],
    },
    {
      slide: "active", latin: "Poecile atricapillus",
      name: en ? "Black-capped chickadee" : "Черношапочная гаичка",
      title: en ? "Why fluff up feathers?" : "Зачем птица распушает перья?",
      finding: en
        ? "Fluffed feathers trap a thicker layer of insulating air. Chickadees forage during the day and can lower body temperature at night to conserve energy."
        : "Распушённые перья удерживают более толстый слой воздуха и замедляют потерю тепла. Днём гаички ищут корм, а ночью могут снижать температуру тела и экономить энергию.",
      caveat: en
        ? "This North American member of the tit family illustrates how an active bird can also save energy at night. Its behaviour does not describe every songbird."
        : "Эта североамериканская птица из семейства синицевых сочетает дневную активность и ночную экономию энергии. У других видов режим может отличаться.",
      refs: ["bird"],
    },
  ];
}
