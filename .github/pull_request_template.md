## What and why

<!-- What changed, and the problem it solves. Link the issue or request. -->

## How it was tested

<!-- Commands you ran and their results, and what you did in the running app. -->

- `npm run check`:
- `npm run a11y` (UI changes):
- In the app:

## Screenshots (UI changes)

<!-- Desktop and mobile (390px). -->

## Accessibility

<!-- Keyboard pass, screen reader + browser used, and what you checked. -->

## Risks and rollback

<!-- What could break, who is affected, and how to undo it (usually: revert the merge commit). -->

## Not verified

<!-- Anything you couldn't check, and why. "Nothing" is a valid answer only if it's true. -->

## Definition of done (ENGINEERING.md §11)

- [ ] `npm run check` passes locally (formatting, lint, types, tests, build, GraphQL)
- [ ] New logic has tests; every bug fix has a regression test (or the PR says why not)
- [ ] I ran the app and used the change for real, on desktop and at 390px
- [ ] UI: `npm run a11y` passes against `npm run dev`
- [ ] UI: `npm run usage` passes, if the change adds, renames or removes a link, button, field or section
- [ ] UI: keyboard pass done (reach everything, visible focus, Escape closes, focus returns)
- [ ] UI: checked on the dark surfaces too (footer, text over photos), where text and focus rings turn light
- [ ] UI: every target is 44×44px or larger (48×48 for icon buttons); no text under 12px; large default font, 320px and text-spacing checks pass (docs/accessibility.md §2.3, §2.4)
- [ ] UI: screen-reader check done, or listed under "Not verified"
- [ ] No secrets, tokens or personal data in code, logs, fixtures or screenshots
- [ ] `README.md` / `ENGINEERING.md` updated if behaviour or workflow changed
- [ ] I re-read the whole diff as a hostile reviewer and fixed what I found
