"""Run against npm start with Playwright for Python. No messages leave the browser."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
base = "http://127.0.0.1:4173/vrael-studio-/"
sizes = [(320,568),(375,812),(390,844),(430,932),(768,1024),(1440,900),(1920,1080),(2560,1440)]
errors = []
def observe(page):
    page.on("pageerror", lambda e: errors.append((page.url,str(e))))
    page.on("console", lambda m: errors.append((page.url,m.text)) if m.type=="error" else None)
    page.set_default_timeout(10000)
def snap(page, name):
    if os.getenv("SHOTS"):
        page.screenshot(path=Path(os.environ["SHOTS"])/(name+".jpg"),quality=92)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM"),args=["--enable-unsafe-swiftshader"])
    for w,h in sizes:
        p=browser.new_page(viewport={"width":w,"height":h},reduced_motion="reduce")
        observe(p)
        for route in ["","en/","projects/yappo/","services/web/","book/","privacy/"]:
            p.goto(base+route)
            p.evaluate("document.fonts.ready")
            assert p.evaluate("document.documentElement.scrollWidth <= innerWidth"),(w,route)
            if not route:
                snap(p,"home-"+str(w))
                if w in [390,1440] and os.getenv("SHOTS"):
                    for section in ["projects","services","lab","studio","process","brief","contact","faq","footer"]:
                        selector="#"+section if section not in ["faq","footer"] else ("section:has(details)" if section=="faq" else "footer")
                        area=p.locator(selector)
                        area.evaluate('e=>e.scrollIntoView()')
                        p.wait_for_timeout(600)
                        area.screenshot(path=Path(os.environ["SHOTS"])/(section+"-"+str(w)+".jpg"),quality=90)
            if route.startswith('projects/') and w in [390,1440]:
                snap(p,"case-"+str(w))
        if w<=768:
            p.locator('.burger').click()
            assert p.locator('#menu').is_visible()
            p.keyboard.press('Escape')
            p.locator('.burger').click()
            p.locator('#menu a').first.click()
            assert p.url==base+'#projects'
            assert not p.locator('#menu').is_visible()
        p.close()
        print('layout',w,h,flush=True)
    for w,h in [(390,844),(1440,900)]:
        p=browser.new_page(viewport={"width":w,"height":h},reduced_motion="no-preference",has_touch=w<500)
        observe(p)
        p.goto(base)
        p.wait_for_selector('#intro',state='hidden')
        p.wait_for_timeout(980)
        logo = p.locator('.rotate-logo')
        assert logo.is_visible()
        assert p.locator('.mast .actions').bounding_box()['y'] < h-44
        snap(p,'motion-'+str(w))
        if w<500: logo.tap()
        else: logo.press('Enter')
        p.wait_for_function("parseFloat(document.querySelector('.heroArt').style.getPropertyValue('--spin')) > 0")
        p.wait_for_timeout(1250)
        p.evaluate('scrollTo(0,innerHeight*.34)')
        p.wait_for_function("parseFloat(document.querySelector('.hero').style.getPropertyValue('--pass')) > 0.3")
        p.wait_for_timeout(350)
        snap(p,'split-'+str(w))
        p.evaluate('scrollTo(0,0)')
        p.wait_for_timeout(350)
        p.locator('.hero .line').click()
        p.wait_for_timeout(1300)
        p.locator('.try').click()
        p.wait_for_timeout(400)
        snap(p,'lesson-'+str(w))
        for answer in [1,0,2]:
            p.locator('.answers button').nth(answer).click()
            assert p.locator('.answers .correct').count()==1
            if '3 / 3' in p.locator('.lessonCount').inner_text() and 'Результат' in p.locator('.lessonCount').inner_text():
                assert '3 / 3' in p.locator('.feedback').inner_text()
            p.locator('#lesson .continue').click()
        p.locator('.answers button').first.click()
        assert p.locator('.answers .miss').count()==1
        p.keyboard.press('Escape')
        assert not p.locator('#lesson').is_visible()
        p.close()
        print('motion, tap, scroll, lesson',w,flush=True)
    p=browser.new_page(viewport={"width":1440,"height":900},reduced_motion="reduce",permissions=['clipboard-read','clipboard-write'])
    observe(p)
    p.goto(base)
    links=set()
    for path in [*p.evaluate("Array.from(document.links,a=>a.href)"),base]:
        if path.startswith(base):links.add(path.split('#')[0])
    for url in links:
        assert p.request.get(url).ok,url
    assert p.request.get(base+'wishes/').ok
    assert p.request.get(base+'missing/').status==404
    p.locator('.reel').click()
    p.wait_for_function("document.querySelector('#reel video').currentTime > 0.3")
    p.keyboard.press('Escape')
    p.wait_for_function("!document.querySelector('#reel').open && document.querySelector('#reel video').paused && document.querySelector('#reel video').currentTime === 0", timeout=1500)
    p.locator('.sound').click()
    assert p.locator('.sound').get_attribute('aria-pressed')=='true'
    p.locator('.sound').click()
    p.locator('header .lang').click()
    assert p.locator('html').get_attribute('lang')=='en'
    p.locator('header .lang').click()
    p.locator('.hero .line').click()
    p.locator('.project').click()
    assert p.url==base+'projects/yappo/'
    p.locator('.try').click()
    p.locator('.dismiss').click()
    for item in p.locator('.gallery button').all():
        item.click()
        assert p.locator('#lightbox').is_visible()
        p.keyboard.press('ArrowRight')
        p.locator('#lightbox button').nth(1).click()
        p.locator('#lightbox button').last.click()
        p.locator('#lightbox button').first.click()
    p.go_back()
    assert p.url.endswith('#projects') and p.evaluate('scrollY')>100
    for card in p.locator('.service').all():
        if card.locator('button').get_attribute('aria-expanded')=='true':
            card.locator('button').click()
        card.locator('button').click()
        p.wait_for_timeout(150)
        assert card.locator('.more').is_visible(),card.inner_text()
        assert p.locator('#services .sculpt').get_attribute('data-mode')==card.get_attribute('data-id')
    print("case, services OK",flush=True)
    p.locator('.experiment').scroll_into_view_if_needed()
    p.wait_for_selector('.labArt canvas')
    for button in p.locator('[data-color],[data-material],#particles,#typefx').all():
        button.click()
        assert button.get_attribute('aria-pressed')=='true'
    p.locator('#exposure').press('ArrowRight')
    p.locator('.experiment').press('ArrowLeft')
    p.locator('#reset').click()
    assert p.locator('#exposure').input_value()=='100'
    assert p.locator('.dust i').count()==0
    for item in p.locator('summary').all():
        item.click()
        assert item.evaluate("e=>e.parentElement.open")
        item.click()
    print("lab, FAQ OK",flush=True)
    for w,h in [(390,844),(1440,900)]:
        p.set_viewport_size({"width":w,"height":h})
        p.evaluate("sessionStorage.clear()")
        p.goto(base)
        p.reload()
        p.locator('header .btn' if w>960 else '.hero .btn').first.click()
        form=p.locator('#request')
        form.locator('button[type=submit],button.wide').click()
        assert form.locator('input:invalid').count()>0
        form.locator('[name=name]').fill('Тест')
        form.locator('[name=product]').select_option('1')
        form.locator('[name=task]').fill('Описание тестовой задачи')
        form.locator('[name=consent]').check()
        form.locator('button.wide').click()
        assert not form.locator('.result').is_visible()
        form.locator('[name=email]').fill('test@example.org')
        file=form.locator('input[type=file]')
        file.set_input_files(dict(name="bad.exe",mimeType="text/plain",buffer=b'issue'))
        assert not file.evaluate("e=>e.checkValidity()")
        file.set_input_files(dict(name="brief.txt",mimeType="text/plain",buffer=b'brief'))
        form.locator('button.wide').click()
        assert form.locator('.result').is_visible()
        form.locator('[data-copy]').click()
        p.wait_for_function("document.querySelector('#toast').textContent.length > 0")
        assert 'Тест' in p.evaluate("navigator.clipboard.readText()")
        planner=p.locator('#planner')
        for n in range(4):
            planner.locator('fieldset:visible label').nth(1).click()
            if n==1:planner.locator('fieldset:visible label').nth(3).click()
            p.locator('#next').click()
        planner.locator('[name=budget]').fill('Обсудим')
        p.locator('#next').click()
        p.locator('#back').click()
        p.reload()
        assert planner.locator('[name=budget]').input_value()=='Обсудим'
        p.locator('#next').click()
        planner.locator('[name=name]').fill('Test')
        planner.locator('[name=telegram]').fill('@teststudio')
        planner.locator('[name=consent]').check()
        p.locator('#next').click()
        brief=planner.locator('.result textarea').input_value()
        assert 'Интернет-магазин' in brief and 'Система авторизации, Административная панель' in brief and 'Обсудим' in brief and 'Цена договорная' in brief,brief
        assert '₽' not in brief and 'скидка' not in brief
        p.locator('footer .top').click()
        assert p.evaluate('scrollY')==0
        print("forms OK",w,flush=True)
    assert not errors,errors
    browser.close()
