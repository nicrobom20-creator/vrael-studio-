// Adapted from the three conversations in yappo/index.html.
// An answer carries its explanation so it can move between positions.
const scenes = [
  [
    ['Кофейня', 'Café'],
    'For here or to go?',
    [
      'Вы берёте кофе с собой. Что ответите бариста?',
      'You’re taking your coffee with you. What do you say?',
    ],
    [
      [
        'For here, please.',
        'Так говорят, если хотят остаться в кафе.',
        'This means you plan to stay at the café.',
      ],
      [
        'To go, please.',
        '«С собой, пожалуйста». В кофейне достаточно короткого «To go».',
        '“To go” tells the barista you’re taking the drink with you.',
      ],
      [
        'No sugar, please.',
        'Так вы попросите кофе без сахара.',
        'This tells the barista how you like your coffee.',
      ],
    ],
    1,
  ],
  [
    ['Метро', 'Subway'],
    'Do you need directions?',
    [
      'Вам предлагают помощь. Как найти ближайшую станцию метро?',
      'Someone offers to help. Ask for the closest subway station.',
    ],
    [
      [
        'Where’s the nearest subway station?',
        'Nearest значит «ближайший». В США метро часто называют subway.',
        '“Nearest” means closest. In the US you’ll often hear “subway”.',
      ],
      [
        'When’s the next train?',
        'When значит «когда». О месте спрашивают с помощью where.',
        '“When” asks about time. Use “where” to ask about a place.',
      ],
      ['How much is a ticket?', 'How much — вопрос о цене.', '“How much” asks about the price.'],
    ],
    0,
  ],
  [
    ['Встреча', 'Meeting a friend'],
    'Are you here yet?',
    [
      'Друг уже в парке. Как сказать, что вы будете через пять минут?',
      'Your friend is at the park. Tell them you’ll arrive in five minutes.',
    ],
    [
      [
        'I got here five minutes ago.',
        'Ago значит «назад». Так говорят о прошлом.',
        '“Ago” refers to the past.',
      ],
      [
        'I’ve been here for five minutes.',
        'Так говорят, если уже ждут пять минут.',
        'This means you’re already there and have been waiting.',
      ],
      [
        'I’ll be there in five minutes.',
        'I’ll — сокращение от I will. In five minutes означает «через пять минут».',
        '“I’ll” is short for “I will”. Here, “in five minutes” refers to the future.',
      ],
    ],
    2,
  ],
]
export function lesson(dialog, l) {
  const t = (ru, en) => (l ? en : ru)
  const get = (key) => dialog.querySelector('.' + key)
  const answers = get('answers'),
    note = get('feedback'),
    next = get('continue')
  let step = 0,
    score = 0
  function render() {
    const [where, question, task, options, correct] = scenes[step]
    get('lessonCount').textContent = step + 1 + ' / ' + scenes.length + '  —  ' + where[l]
    get('phrase').textContent = question
    get('task').textContent = task[l]
    answers.replaceChildren()
    note.textContent = ''
    next.hidden = true
    for (const [idx, answer] of options.entries()) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.lang = 'en'
      btn.textContent = answer[0]
      btn.onclick = () => {
        const ok = idx === correct
        if (ok) score++
        for (const candidate of answers.children) candidate.disabled = true
        answers.children[correct].classList.add('correct')
        if (!ok) btn.classList.add('miss')
        note.textContent =
          (ok
            ? t('Верно! ', 'Correct! ')
            : t('Подходящий ответ — ', 'A better reply is ') + options[correct][0] + ' ') + answer[1 + l]
        const done = step === scenes.length - 1
        if (done) {
          get('lessonCount').textContent =
            t('Результат', 'Score') + '   ' + score + ' / ' + scenes.length
          note.textContent +=
            t(' Ваш результат — ', ' Your score is ') + score + ' / ' + scenes.length + '.'
        }
        next.textContent = done ? t('Пройти ещё раз', 'Try again') : t('Дальше', 'Next')
        next.hidden = false
        next.focus({ preventScroll: true })
        if (next.getBoundingClientRect().bottom > dialog.getBoundingClientRect().bottom)
          next.scrollIntoView({ block: 'nearest' })
      }
      answers.append(btn)
    }
    dialog.scrollTop = 0
    get('phrase').focus({ preventScroll: true })
  }
  next.onclick = () => {
    if (++step === scenes.length) {
      step = 0
      score = 0
    }
    render()
  }
  get('dismiss').onclick = () => dialog.close()
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close()
  }
  dialog.showModal()
  render()
}
