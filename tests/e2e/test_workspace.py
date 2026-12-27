"""工作台布局、快捷入口与任务切换。"""

import pytest

from .helpers import fulfill_json, task_snapshot

pytestmark = pytest.mark.e2e


def open_workspace(page, base_url, tasks=None):
    page.route("**/api/**", lambda route: fulfill_json(route, []))
    page.route("**/api/tasks", lambda route: fulfill_json(route, tasks or []))
    page.goto(base_url)
    page.wait_for_function("state.ws !== null")


def test_mobile_navigation_and_keyboard(page, base_url):
    page.emulate_media(color_scheme="dark", reduced_motion="reduce")
    open_workspace(page, base_url)
    assert page.evaluate("document.documentElement.dataset.theme") == "dark"
    for width in (320, 768, 1024, 1440, 390):
        page.set_viewport_size({"width": width, "height": 844})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.click('[data-nav="accounts"]')
    assert page.locator("#add-saved").is_visible()
    page.keyboard.press("Escape")
    page.click('[data-nav="logs"]')
    page.focus('[data-tab="logs"]')
    page.keyboard.press("ArrowRight")
    assert page.locator("#panel-network").is_visible()
    page.keyboard.press("Escape")
    page.wait_for_selector('[data-nav="tasks"][aria-current="page"]')
    assert page.evaluate("document.activeElement.dataset.nav") == "logs"


def test_quick_practice_survives_late_login(page, base_url):
    open_workspace(page, base_url)
    loading = task_snapshot(status="INITIALIZING")
    page.route("**/api/tasks", lambda route: fulfill_json(route, loading, 202))
    page.route("**/api/tasks/T1", lambda route: fulfill_json(route, loading))
    page.click('.quick-mode[data-mode="practice"]')
    page.fill("#add-username", "demo")
    page.fill("#add-password", "mock_password")
    page.click("#add-submit")
    page.wait_for_selector("#stage-content")
    for _ in range(2):
        page.evaluate("t => handleEvent({type:'task.updated', data:t})", task_snapshot())
        page.wait_for_selector("#stage-body > #practice-form")
    assert page.locator("#add-password").input_value() == ""
    assert page.locator("#practice-submit").is_enabled()


def test_task_selection_follows_updates_and_removal(page, base_url):
    second = task_snapshot(id="T2", name="第二个任务", status="RUNNING")
    open_workspace(page, base_url, [task_snapshot(), second])
    page.click('.rail-task[data-id="T2"]')
    assert page.locator('.rail-task[aria-pressed="true"]').get_attribute("data-id") == "T2"
    second.update(status="COMPLETED", progress_percent=100)
    page.evaluate("t => handleEvent({type:'task.updated', data:t})", second)
    assert page.locator(".stage-running h3").inner_text() == "已完成"
    assert page.locator(".progress-ring").get_attribute("aria-valuenow") == "100"
    page.evaluate("handleEvent({type:'task.removed', data:{id:'T2'}})")
    assert page.locator(".mode-option").count() == 2
    assert page.locator('.rail-task[aria-pressed="true"]').get_attribute("data-id") == "T1"


def test_diagnostics_lazy_render_and_filter(page, base_url):
    open_workspace(page, base_url)
    page.evaluate("""() => {
        handleEvent({type:'log.append', data:{level:'ERROR', ts:0, message:'demo'}});
        handleEvent({type:'network.append', data:{method:'GET', status_code:200, url:'/example'}});
    }""")
    assert page.locator(".log-row, .net-row").count() == 0
    assert page.locator("#log-nav-count").inner_text() == "1"
    page.click('[data-nav="logs"]')
    assert page.locator(".log-message").inner_text() == "demo"
    page.click("#log-clear")
    assert page.locator("#log-nav-count").is_hidden()
    page.click('[data-tab="network"]')
    page.select_option("#net-method", "POST")
    assert page.locator("#net-count").inner_text() == "0 条"
    page.evaluate("appendNetwork({method:'POST', status_code:201, url:'/post'})")
    assert page.locator("#net-count").inner_text() == "1 条"
    assert page.locator(".net-url").inner_text() == "/post"
