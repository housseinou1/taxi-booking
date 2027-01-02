import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { filterTopNavItems } from "./permissions/topNavConfig";
import { HR_LANG_EVENT, readHrLang } from "../employees/hrCopy";
import { navText } from "./navCopy";
import { resolveNavPath } from "./permissions/sidebarNavConfig";
import { usePermissions } from "../permissions/PermissionContext";
import AdminTopNavIcon from "./AdminTopNavIcons";
import { tr } from "../../i18nText";

const normalize = (value) => (value || "").replace(/\/+$/, "") || "/";

const MORE_GROUP_ID = "__more";
/** Space kept free at the trailing edge for the "More" button when it appears. */
const MORE_RESERVE_PX = 150;

export default function AdminTopNav({ pathname, mobileOpen, onMobileClose }) {
  const { permissions } = usePermissions();
  const [hrLang, setHrLang] = useState(readHrLang);
  const groups = useMemo(() => filterTopNavItems(permissions, hrLang), [permissions, hrLang]);

  useEffect(() => {
    const sync = () => setHrLang(readHrLang());
    window.addEventListener(HR_LANG_EVENT, sync);
    return () => window.removeEventListener(HR_LANG_EVENT, sync);
  }, []);
  const [openId, setOpenId] = useState(null);
  const [openSubId, setOpenSubId] = useState(null);
  const [openMoreGroupIds, setOpenMoreGroupIds] = useState(() => new Set());
  const [visibleCount, setVisibleCount] = useState(groups.length);
  const [edgeAlignId, setEdgeAlignId] = useState(null);
  const navRef = useRef(null);
  const groupBtnRefs = useRef([]);
  const wrapRefs = useRef([]);
  const menuItemRefsByGroup = useRef({});

  const isRtl = hrLang === "ar";
  const hasOverflow = !mobileOpen && visibleCount < groups.length;
  const overflowGroups = hasOverflow ? groups.slice(visibleCount) : [];
  const lastGroupBtnIndex = hasOverflow ? visibleCount : groups.length - 1;

  const isActive = useCallback(
    (path) => {
      if (!path) return false;
      const current = normalize(pathname);
      const target = normalize(path);
      if (current === target) return true;
      return target !== "/admin" && current.startsWith(`${target}/`);
    },
    [pathname]
  );

  // Leaf items highlight only on an exact match so sibling pages never share
  // the active state (e.g. Notifications Dashboard vs Create Broadcast).
  const isLeafActive = useCallback(
    (path) => !!path && normalize(pathname) === normalize(path),
    [pathname]
  );

  const treeContainsActive = useCallback(
    (children) =>
      (children || []).some((c) =>
        c.children?.length ? treeContainsActive(c.children) : isActive(resolveNavPath(c, permissions))
      ),
    [isActive, permissions]
  );

  const groupActive = useCallback((children) => treeContainsActive(children), [treeContainsActive]);

  const navigate = useCallback(
    (path) => {
      if (!path) return;
      try {
        const targetUrl = new URL(path, window.location.origin);
        const currentUrl = new URL(window.location.href);
        const pathChanged = normalize(targetUrl.pathname) !== normalize(currentUrl.pathname);
        const queryChanged = targetUrl.search !== currentUrl.search;
        if (pathChanged || queryChanged) {
          window.location.href = path;
        }
      } catch {
        if (normalize(path) !== normalize(pathname)) {
          window.location.href = path;
        }
      }
      onMobileClose?.();
      setOpenId(null);
      setOpenSubId(null);
    },
    [onMobileClose, pathname]
  );

  const closePanel = useCallback(() => {
    setOpenId(null);
    setOpenSubId(null);
  }, []);

  const focusGroupButton = useCallback((index) => {
    const el = groupBtnRefs.current[index];
    if (el && typeof el.focus === "function") el.focus();
  }, []);

  const focusMenuItem = useCallback((groupId, index) => {
    const list = menuItemRefsByGroup.current[groupId];
    const el = list?.[index];
    if (el && typeof el.focus === "function") el.focus();
  }, []);

  // When a group opens, auto-expand only the sub-section containing the
  // current page; every other section stays collapsed. The More panel
  // searches its overflowed groups for the active section the same way.
  const openGroup = useCallback(
    (groupId) => {
      const sourceChildren =
        groupId === MORE_GROUP_ID
          ? overflowGroups.flatMap((g) => g.children || [])
          : groups.find((g) => g.id === groupId)?.children || [];
      const activeSection = sourceChildren.find(
        (c) =>
          c.children?.length &&
          c.children.some((leaf) => isLeafActive(resolveNavPath(leaf, permissions)))
      );
      setOpenSubId(activeSection?.id || null);
      if (groupId === MORE_GROUP_ID) {
        // Departments open collapsed by default; only the department holding
        // the current page auto-expands so the active item stays visible.
        const activeDept = overflowGroups.find((g) => treeContainsActive(g.children));
        setOpenMoreGroupIds(activeDept ? new Set([activeDept.id]) : new Set());
      }
      setOpenId(groupId);
    },
    [groups, overflowGroups, isLeafActive, treeContainsActive, permissions]
  );

  const toggleMoreGroup = useCallback((groupId) => {
    setOpenMoreGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  }, []);

  /**
   * Keep every section on one balanced row when it fits. When it does not,
   * trailing groups move into the "More" dropdown instead of wrapping to a
   * ragged second row. Hidden wrappers stay mounted (visibility:hidden) so
   * their natural widths remain measurable on each resize.
   */
  const recomputeOverflow = useCallback(() => {
    const nav = navRef.current;
    if (!nav || nav.clientWidth === 0) return;
    const wraps = wrapRefs.current.slice(0, groups.length).filter(Boolean);
    const total = wraps.reduce((sum, el) => sum + el.offsetWidth, 0);
    if (total === 0) {
      setVisibleCount(groups.length);
      return;
    }
    const styles = window.getComputedStyle(nav);
    const inner =
      nav.clientWidth - (parseFloat(styles.paddingLeft) || 0) - (parseFloat(styles.paddingRight) || 0);
    if (total <= inner) {
      setVisibleCount(groups.length);
      return;
    }
    let acc = 0;
    let count = 0;
    for (const el of wraps) {
      acc += el.offsetWidth;
      if (acc > inner - MORE_RESERVE_PX) break;
      count += 1;
    }
    setVisibleCount(Math.max(1, count));
  }, [groups.length]);

  useLayoutEffect(() => {
    recomputeOverflow();
  }, [recomputeOverflow, groups, mobileOpen]);

  useEffect(() => {
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", recomputeOverflow);
      return () => window.removeEventListener("resize", recomputeOverflow);
    }
    const ro = new ResizeObserver(recomputeOverflow);
    if (navRef.current) ro.observe(navRef.current);
    window.addEventListener("resize", recomputeOverflow);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", recomputeOverflow);
    };
  }, [recomputeOverflow]);

  /**
   * Flip a panel to the trailing edge when opening it would push it past the
   * viewport boundary (mirrored automatically under RTL via logical CSS).
   */
  const toggleGroup = useCallback(
    (groupId, wrapEl) => {
      if (openId === groupId) {
        setOpenId(null);
        setOpenSubId(null);
        return;
      }
      if (wrapEl) {
        const rect = wrapEl.getBoundingClientRect();
        const nearEdge = isRtl ? rect.right < 320 : window.innerWidth - rect.left < 320;
        setEdgeAlignId(nearEdge ? groupId : null);
      }
      openGroup(groupId);
    },
    [isRtl, openId, openGroup]
  );

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") closePanel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closePanel]);

  useEffect(() => {
    const onDoc = (e) => {
      if (!navRef.current?.contains(e.target)) closePanel();
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [closePanel]);

  const handleGroupKeyDown = useCallback(
    (e, group, groupIndex) => {
      const key = e.key;

      if (key === "ArrowDown") {
        e.preventDefault();
        if (openId !== group.id) openGroup(group.id);
        // After paint, focus first item
        setTimeout(() => focusMenuItem(group.id, 0), 0);
        return;
      }

      if (key === "ArrowUp") {
        e.preventDefault();
        if (openId !== group.id) openGroup(group.id);
        setTimeout(() => {
          const list = menuItemRefsByGroup.current[group.id] || [];
          const last = list.length - 1;
          focusMenuItem(group.id, last >= 0 ? last : 0);
        }, 0);
        return;
      }

      if (key === "ArrowRight") {
        e.preventDefault();
        closePanel();
        const next = Math.min(groupIndex + 1, lastGroupBtnIndex);
        focusGroupButton(next);
        return;
      }

      if (key === "ArrowLeft") {
        e.preventDefault();
        closePanel();
        const prev = Math.max(groupIndex - 1, 0);
        focusGroupButton(prev);
        return;
      }

      if (key === "Home") {
        e.preventDefault();
        closePanel();
        focusGroupButton(0);
        return;
      }

      if (key === "End") {
        e.preventDefault();
        closePanel();
        focusGroupButton(lastGroupBtnIndex);
        return;
      }

      if (key === "Enter" || key === " ") {
        if (openId === group.id) {
          e.preventDefault();
          const firstPath = resolveNavPath(group.children[0], permissions);
          navigate(firstPath);
        }
      }
    },
    [closePanel, focusGroupButton, focusMenuItem, groups.length, lastGroupBtnIndex, navigate, openGroup, openId, permissions]
  );

  /** ArrowUp/Down cycle the flat item list inside the More panel. */
  const handleMoreButtonKeyDown = useCallback(
    (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        openGroup(MORE_GROUP_ID);
        setTimeout(() => {
          const list = menuItemRefsByGroup.current[MORE_GROUP_ID] || [];
          focusMenuItem(MORE_GROUP_ID, e.key === "ArrowUp" ? list.length - 1 : 0);
        }, 0);
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        closePanel();
        focusGroupButton(Math.max(visibleCount - 1, 0));
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        closePanel();
        focusGroupButton(0);
      }
    },
    [closePanel, focusGroupButton, focusMenuItem, openGroup, visibleCount]
  );

  const handleMoreItemKeyDown = useCallback(
    (e, idx) => {
      const list = menuItemRefsByGroup.current[MORE_GROUP_ID] || [];
      if (e.key === "ArrowDown") {
        e.preventDefault();
        focusMenuItem(MORE_GROUP_ID, (idx + 1) % list.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        focusMenuItem(MORE_GROUP_ID, (idx - 1 + list.length) % list.length);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        closePanel();
        focusGroupButton(visibleCount);
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        closePanel();
        focusGroupButton(Math.max(visibleCount - 1, 0));
      }
    },
    [closePanel, focusGroupButton, focusMenuItem, visibleCount]
  );

  const handleMenuItemKeyDown = useCallback(
    (e, idx, group, groupIndex) => {
      const n = (menuItemRefsByGroup.current[group.id] || []).length || group.children.length;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        focusMenuItem(group.id, (idx + 1) % n);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        focusMenuItem(group.id, (idx - 1 + n) % n);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        closePanel();
        focusGroupButton(groupIndex);
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        closePanel();
        const next = Math.min(groupIndex + 1, lastGroupBtnIndex);
        focusGroupButton(next);
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        closePanel();
        const prev = Math.max(groupIndex - 1, 0);
        focusGroupButton(prev);
        return;
      }
    },
    [closePanel, focusGroupButton, focusMenuItem, lastGroupBtnIndex]
  );

  let moreItemIndex = -1;

  return (
    <>
      {mobileOpen ? (
        <button
          type="button"
          className="admin-shell__primary-backdrop"
          aria-label={navText(hrLang, "_closeMenu") || tr("ui.close_navigation_menu", "Close navigation menu")}
          onClick={onMobileClose}
        />
      ) : null}

      <nav
        ref={navRef}
        dir={isRtl ? "rtl" : "ltr"}
        className={`admin-shell__primary-nav ${mobileOpen ? "admin-shell__primary-nav--mobile-open" : ""}`}
        aria-label={navText(hrLang, "_primary") || "Primary"}
      >
        {groups.map((group, groupIndex) => {
          const active = groupActive(group.children);
          const expanded = openId === group.id;
          const panelId = `admin-nav-panel-${group.id}`;
          const labelId = `admin-nav-label-${group.id}`;
          const overflowed = !mobileOpen && groupIndex >= visibleCount;

          if (expanded) {
            menuItemRefsByGroup.current[group.id] = [];
          }

          return (
            <div
              key={group.id}
              ref={(el) => {
                wrapRefs.current[groupIndex] = el;
              }}
              aria-hidden={overflowed || undefined}
              onMouseEnter={(e) => {
                if (overflowed) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const nearEdge = isRtl ? rect.right < 320 : window.innerWidth - rect.left < 320;
                setEdgeAlignId(nearEdge ? group.id : null);
              }}
              className={`admin-shell__nav-mega-wrap${expanded ? " admin-shell__nav-mega-wrap--open" : ""}${overflowed ? " admin-shell__nav-mega-wrap--overflowed" : ""}`}
            >
              <button
                ref={(el) => {
                  groupBtnRefs.current[groupIndex] = el;
                }}
                type="button"
                id={labelId}
                tabIndex={overflowed ? -1 : undefined}
                className={`admin-shell__nav-top ${active ? "admin-shell__nav-top--active" : ""}`}
                aria-expanded={expanded}
                aria-haspopup="true"
                aria-controls={panelId}
                onClick={(e) => toggleGroup(group.id, e.currentTarget.parentElement)}
                onKeyDown={(e) => handleGroupKeyDown(e, group, groupIndex)}
              >
                <span className="admin-shell__nav-top-icon" aria-hidden="true">
                  <AdminTopNavIcon name={group.icon} />
                </span>
                <span className="admin-shell__nav-top-label">{group.label}</span>
                <span className="admin-shell__nav-top-caret" aria-hidden="true">
                  ▾
                </span>
              </button>

              <div
                className={`admin-shell__nav-mega${edgeAlignId === group.id ? " admin-shell__nav-mega--edge" : ""}`}
                id={panelId}
                role="menu"
                aria-labelledby={labelId}
                hidden={!expanded}
              >
                {(() => {
                  let itemIndex = -1;
                  const renderLeaf = (child, focusable) => {
                    const path = resolveNavPath(child, permissions);
                    const childActive = isLeafActive(path);
                    const idx = focusable ? ++itemIndex : -1;
                    return (
                      <button
                        key={child.id}
                        ref={(el) => {
                          if (!expanded || !focusable) return;
                          const arr = menuItemRefsByGroup.current[group.id] || (menuItemRefsByGroup.current[group.id] = []);
                          arr[idx] = el;
                        }}
                        type="button"
                        role="menuitem"
                        tabIndex={expanded && focusable ? 0 : -1}
                        className={`admin-shell__nav-mega-item ${childActive ? "admin-shell__nav-mega-item--active" : ""}${child.danger ? " admin-shell__nav-mega-item--danger" : ""}`}
                        aria-current={childActive ? "page" : undefined}
                        onClick={() => navigate(path)}
                        onKeyDown={(e) => {
                          if (idx >= 0) handleMenuItemKeyDown(e, idx, group, groupIndex);
                        }}
                      >
                        <span className="admin-shell__nav-mega-ico" aria-hidden="true">
                          <AdminTopNavIcon name={child.icon} />
                        </span>
                        <span>{child.label}</span>
                      </button>
                    );
                  };
                  return group.children.map((child) => {
                    if (!child.children?.length) return renderLeaf(child, true);
                    const subOpen = openSubId === child.id;
                    return (
                      <div className="admin-shell__nav-mega-section" key={child.id} role="group" aria-label={child.label}>
                        <button
                          type="button"
                          className={`admin-shell__nav-mega-heading admin-shell__nav-mega-heading--toggle${subOpen ? " is-open" : ""}`}
                          aria-expanded={subOpen}
                          tabIndex={expanded ? 0 : -1}
                          onClick={() => setOpenSubId(subOpen ? null : child.id)}
                        >
                          <AdminTopNavIcon name={child.icon} />
                          <span className="admin-shell__nav-mega-heading-label">{child.label}</span>
                          <span className="admin-shell__nav-mega-heading-caret" aria-hidden="true">
                            {subOpen ? "▾" : "▸"}
                          </span>
                        </button>
                        <div className="admin-shell__nav-mega-sub" hidden={!subOpen}>
                          {child.children.map((leaf) => renderLeaf(leaf, subOpen))}
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          );
        })}

        {hasOverflow ? (
          <div
            className={`admin-shell__nav-mega-wrap admin-shell__nav-mega-wrap--more${openId === MORE_GROUP_ID ? " admin-shell__nav-mega-wrap--open" : ""}`}
          >
            <button
              ref={(el) => {
                groupBtnRefs.current[visibleCount] = el;
              }}
              type="button"
              id="admin-nav-label-more"
              className={`admin-shell__nav-top admin-shell__nav-top--more${
                overflowGroups.some((g) => groupActive(g.children)) ? " admin-shell__nav-top--active" : ""
              }`}
              aria-expanded={openId === MORE_GROUP_ID}
              aria-haspopup="true"
              aria-controls="admin-nav-panel-more"
              onClick={(e) => toggleGroup(MORE_GROUP_ID, e.currentTarget.parentElement)}
              onKeyDown={handleMoreButtonKeyDown}
            >
              <span className="admin-shell__nav-top-icon" aria-hidden="true">
                <AdminTopNavIcon name="menu" />
              </span>
              <span className="admin-shell__nav-top-label">{navText(hrLang, "_more") || "More"}</span>
              <span className="admin-shell__nav-top-caret" aria-hidden="true">
                ▾
              </span>
            </button>

            <div
              className="admin-shell__nav-mega admin-shell__nav-mega--more admin-shell__nav-mega--edge"
              id="admin-nav-panel-more"
              role="menu"
              aria-labelledby="admin-nav-label-more"
              hidden={openId !== MORE_GROUP_ID}
            >
              {(() => {
                if (openId === MORE_GROUP_ID) {
                  menuItemRefsByGroup.current[MORE_GROUP_ID] = [];
                }
                const renderMoreLeaf = (child, focusable) => {
                  const flatIndex = focusable ? ++moreItemIndex : -1;
                  const path = resolveNavPath(child, permissions);
                  const childActive = isLeafActive(path);
                  return (
                    <button
                      key={child.id}
                      ref={(el) => {
                        if (openId !== MORE_GROUP_ID || !focusable) return;
                        const arr =
                          menuItemRefsByGroup.current[MORE_GROUP_ID] ||
                          (menuItemRefsByGroup.current[MORE_GROUP_ID] = []);
                        arr[flatIndex] = el;
                      }}
                      type="button"
                      role="menuitem"
                      tabIndex={openId === MORE_GROUP_ID && focusable ? 0 : -1}
                      className={`admin-shell__nav-mega-item ${childActive ? "admin-shell__nav-mega-item--active" : ""}${child.danger ? " admin-shell__nav-mega-item--danger" : ""}`}
                      aria-current={childActive ? "page" : undefined}
                      onClick={() => navigate(path)}
                      onKeyDown={(e) => {
                        if (flatIndex >= 0) handleMoreItemKeyDown(e, flatIndex);
                      }}
                    >
                      <span className="admin-shell__nav-mega-ico" aria-hidden="true">
                        <AdminTopNavIcon name={child.icon} />
                      </span>
                      <span>{child.label}</span>
                    </button>
                  );
                };
                return overflowGroups.map((group) => {
                  const deptOpen = openMoreGroupIds.has(group.id);
                  return (
                    <div className="admin-shell__nav-mega-section" key={group.id} role="group" aria-label={group.label}>
                      <button
                        type="button"
                        className={`admin-shell__nav-mega-heading admin-shell__nav-mega-heading--toggle${deptOpen ? " is-open" : ""}`}
                        aria-expanded={deptOpen}
                        tabIndex={openId === MORE_GROUP_ID ? 0 : -1}
                        onClick={() => toggleMoreGroup(group.id)}
                      >
                        <AdminTopNavIcon name={group.icon} />
                        <span className="admin-shell__nav-mega-heading-label">{group.label}</span>
                        <span className="admin-shell__nav-mega-heading-caret" aria-hidden="true">
                          {deptOpen ? "▾" : "▸"}
                        </span>
                      </button>
                      <div hidden={!deptOpen}>
                        {group.children.map((child) => {
                          if (child.children?.length) {
                            const subOpen = openSubId === child.id;
                            return (
                              <div key={child.id} className="admin-shell__nav-mega-subsection">
                                <button
                                  type="button"
                                  className={`admin-shell__nav-mega-heading admin-shell__nav-mega-heading--toggle${subOpen ? " is-open" : ""}`}
                                  aria-expanded={subOpen}
                                  tabIndex={openId === MORE_GROUP_ID && deptOpen ? 0 : -1}
                                  onClick={() => setOpenSubId(subOpen ? null : child.id)}
                                >
                                  <AdminTopNavIcon name={child.icon} />
                                  <span className="admin-shell__nav-mega-heading-label">{child.label}</span>
                                  <span className="admin-shell__nav-mega-heading-caret" aria-hidden="true">
                                    {subOpen ? "▾" : "▸"}
                                  </span>
                                </button>
                                <div className="admin-shell__nav-mega-sub" hidden={!subOpen}>
                                  {child.children.map((leaf) => renderMoreLeaf(leaf, subOpen && deptOpen))}
                                </div>
                              </div>
                            );
                          }
                          return renderMoreLeaf(child, deptOpen);
                        })}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        ) : null}
      </nav>
    </>
  );
}
