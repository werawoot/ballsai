// React 19.3's own fix (facebook/react#35494), put into the React that Next 15.5 brings along (a 19.2 from August
// 2025) while the browser's scripts are built. Next 16.2 and later have it: remove this file and its rule in
// next.config.js with that update.
//
// A page reaches a phone in pieces. When its scripts are already in the browser's cache, React starts before the last
// piece is there, waits where something is missing, and goes on from the wrong place in the page: it then believes the
// server sent another page, throws this one away and draws it all again (error 418). Whatever was tapped or typed until
// then is lost. scripts/e2e/slow-page-flow.mjs walks it; docs/e2e.md, "Findings (26 Dec 2026)", has the numbers.
const BEFORE = `    case 5:
      resetHooksOnUnwind(next);
    default:
      unwindInterruptedWork(current, next),`
const AFTER = `    case 5:
      resetHooksOnUnwind(next);
      var fiber = next;
      fiber === hydrationParentFiber &&
        (isHydrating
          ? (popToNextHostParent(fiber),
            5 === fiber.tag &&
              null != fiber.stateNode &&
              (nextHydratableInstance = fiber.stateNode))
          : (popToNextHostParent(fiber), (isHydrating = !0)));
    default:
      unwindInterruptedWork(current, next),`

module.exports = function patchReactHydration(source) {
  if (source.split(BEFORE).length !== 2) throw new Error('Next.js brought another React. If its replaySuspendedUnitOfWork puts nextHydratableInstance back, remove scripts/patch-react-hydration.cjs and its rule in next.config.js.')
  return source.replace(BEFORE, () => AFTER)
}
