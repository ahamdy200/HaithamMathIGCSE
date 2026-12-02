import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, X, type LucideIcon } from 'lucide-react';

export interface AppSidebarBrand {
  title: string;
  subtitle?: string;
  monogram: string;
  logoSrc?: string;
  onHomeClick?: () => void;
}

export interface AppSidebarSubItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  leadingText?: string;
  leadingColor?: string;
  isActive?: boolean;
  onClick: () => void;
  onMouseEnter?: () => void;
  onFocus?: () => void;
}

export interface AppSidebarLinkItem {
  kind: 'link';
  id: string;
  label: string;
  tooltip?: string;
  icon: LucideIcon;
  isActive?: boolean;
  badgeText?: string;
  badgeTone?: 'default' | 'warning' | 'accent';
  showDotWhenCollapsed?: boolean;
  dotColorClass?: string;
  onClick: () => void;
  onMouseEnter?: () => void;
  onFocus?: () => void;
}

export interface AppSidebarGroupItem {
  kind: 'group';
  id: string;
  label: string;
  tooltip?: string;
  icon: LucideIcon;
  isActive?: boolean;
  isOpen: boolean;
  onToggleOpen: () => void;
  onCollapsedClick?: () => void;
  badgeText?: string;
  showDotWhenCollapsed?: boolean;
  dotColorClass?: string;
  onMouseEnter?: () => void;
  onFocus?: () => void;
  children: AppSidebarSubItem[];
}

export type AppSidebarNavItem = AppSidebarLinkItem | AppSidebarGroupItem;

export interface AppSidebarSection {
  id: string;
  title?: string;
  items: AppSidebarNavItem[];
  notice?: string;
}

export interface AppSidebarPromoCard {
  id: string;
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  badgeText?: string;
  defaultOpen?: boolean;
  content: React.ReactNode;
}

export interface AppSidebarFooter {
  user?: {
    initials: string;
    fullName: string;
    subtitle?: string;
  };
  action: {
    label: string;
    icon: LucideIcon;
    onClick: () => void;
    tone?: 'danger' | 'neutral';
  };
}

export interface AppSidebarProps {
  brand: AppSidebarBrand;
  sections: AppSidebarSection[];
  promoCard?: AppSidebarPromoCard;
  footer: AppSidebarFooter;
  isDesktopCollapsed: boolean;
  onToggleDesktopCollapse: () => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onVisualCollapseChange?: (isRailOnly: boolean) => void;
  ariaLabel?: string;
}

const WIDTH_TRANSITION =
  'transition-[width,transform,box-shadow] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[width,transform]';
const PILL_TRANSITION =
  'transition-[background-color,color,width,border-color,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98]';
const LABEL_TRANSITION =
  'transition-[opacity,transform] ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap overflow-hidden';

export function AppSidebar({
  brand,
  sections,
  promoCard,
  footer,
  isDesktopCollapsed,
  onToggleDesktopCollapse,
  isOpenMobile,
  onCloseMobile,
  onVisualCollapseChange,
  ariaLabel = 'Primary Sidebar Navigation',
}: AppSidebarProps) {
  const [isHoverPeek, setIsHoverPeek] = useState(false);
  const [promoOpen, setPromoOpen] = useState(promoCard?.defaultOpen ?? false);
  const [railTooltip, setRailTooltip] = useState<{ label: string; top: number } | null>(null);

  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressHoverRef = useRef(false);
  const prevCollapsedRef = useRef(isDesktopCollapsed);

  const isRailOnly = Boolean(isDesktopCollapsed && !isHoverPeek && !isOpenMobile);

  const clearHoverTimer = () => {
    if (hoverTimerRef.current !== null) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  useEffect(() => {
    onVisualCollapseChange?.(isRailOnly);
  }, [isRailOnly, onVisualCollapseChange]);

  // Synchronize hover suppression when desktop collapse toggles via click/shortcut.
  useEffect(() => {
    if (prevCollapsedRef.current !== isDesktopCollapsed) {
      clearHoverTimer();
      setIsHoverPeek(false);
      setRailTooltip(null);
      suppressHoverRef.current = isDesktopCollapsed;
      prevCollapsedRef.current = isDesktopCollapsed;
    }
  }, [isDesktopCollapsed]);

  // Global Cmd+\ (macOS) / Ctrl+\ (Windows/Linux) shortcut + Escape closes mobile drawer.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === '\\' || e.code === 'Backslash')) {
        e.preventDefault();
        clearHoverTimer();
        setIsHoverPeek(false);
        setRailTooltip(null);
        suppressHoverRef.current = true;
        onToggleDesktopCollapse();
      } else if (e.key === 'Escape' && isOpenMobile) {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onToggleDesktopCollapse, isOpenMobile, onCloseMobile]);

  useEffect(() => {
    return () => clearHoverTimer();
  }, []);

  const handleAsidePointerEnterOrMove = (e: React.MouseEvent<HTMLElement>) => {
    if (!isDesktopCollapsed || isOpenMobile) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-seam-toggle="true"]')) return;

    if (suppressHoverRef.current) {
      if (e.clientX <= 54) {
        suppressHoverRef.current = false;
      } else {
        return;
      }
    }

    if (!isHoverPeek && hoverTimerRef.current === null) {
      hoverTimerRef.current = setTimeout(() => {
        hoverTimerRef.current = null;
        setRailTooltip(null);
        setIsHoverPeek(true);
      }, 110);
    }
  };

  const handleAsideMouseLeave = () => {
    clearHoverTimer();
    setRailTooltip(null);
    setIsHoverPeek(false);
    suppressHoverRef.current = false;
  };

  const handleSeamToggleClick = () => {
    clearHoverTimer();
    setRailTooltip(null);
    if (!isRailOnly) {
      // Collapse immediately to the 68px rail (including collapsing a hover-peek).
      suppressHoverRef.current = true;
      setIsHoverPeek(false);
      if (!isDesktopCollapsed) {
        onToggleDesktopCollapse();
      }
    } else {
      suppressHoverRef.current = false;
      onToggleDesktopCollapse();
    }
  };

  const showRailTooltip = (e: React.MouseEvent<HTMLElement>, label: string) => {
    if (!isRailOnly) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setRailTooltip({ label, top: Math.round(rect.top + rect.height / 2) });
  };

  const hideRailTooltip = () => setRailTooltip(null);

  const labelStateClass = isRailOnly
    ? 'opacity-0 -translate-x-2 duration-100 pointer-events-none'
    : 'opacity-100 translate-x-0 duration-200 delay-[40ms]';

  const FooterActionIcon = footer.action.icon;
  const PromoIcon = promoCard?.icon;

  return (
    <>
      {/* Desktop synchronized flow spacer */}
      <div
        aria-hidden="true"
        className={`hidden md:block shrink-0 ${WIDTH_TRANSITION} ${
          isDesktopCollapsed ? 'md:w-[68px]' : 'md:w-[240px]'
        }`}
      />

      {/* Mobile backdrop */}
      <div
        aria-hidden="true"
        onClick={onCloseMobile}
        className={`fixed inset-0 bg-black/60 backdrop-blur-[1px] z-40 md:hidden transition-opacity duration-300 ease-[cubic-bezier(0.2,0,0,1)] ${
          isOpenMobile ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Single fixed floating rail tooltip */}
      <div
        role="tooltip"
        aria-hidden={!isRailOnly || !railTooltip}
        style={{ top: railTooltip?.top ?? -999 }}
        className={`hidden md:block fixed left-[80px] -translate-y-1/2 z-[70] bg-[#0E2036] text-[#F8FAFC] text-[12.5px] font-medium px-[10px] py-[6px] rounded-[8px] border border-[#2A4D77] shadow-[0_6px_18px_rgba(19,41,75,0.4)] pointer-events-none transition-[opacity,transform] duration-[140ms] ease-out whitespace-nowrap ${
          isRailOnly && railTooltip ? 'opacity-100 translate-x-0' : 'opacity-0 -translate-x-1'
        }`}
      >
        {railTooltip?.label || ''}
      </div>

      {/* Fixed Sidebar Drawer / Rail */}
      <aside
        aria-label={ariaLabel}
        onMouseEnter={handleAsidePointerEnterOrMove}
        onMouseMove={handleAsidePointerEnterOrMove}
        onMouseLeave={handleAsideMouseLeave}
        className={`fixed top-0 left-0 z-50 h-[100dvh] bg-[#163252] text-[#F8FAFC] border-r border-[#2A4D77] flex flex-col w-[240px] ${WIDTH_TRANSITION} ${
          isRailOnly ? 'md:w-[68px]' : 'md:w-[240px]'
        } ${
          isOpenMobile
            ? 'translate-x-0 shadow-2xl'
            : '-translate-x-full md:translate-x-0'
        } ${
          isDesktopCollapsed && isHoverPeek && !isOpenMobile
            ? 'md:shadow-[12px_0_32px_rgba(19,41,75,0.42)]'
            : ''
        }`}
      >
        {/* Seam-mounted directional toggle button */}
        <button
          type="button"
          data-seam-toggle="true"
          onClick={handleSeamToggleClick}
          title={isRailOnly ? 'Expand sidebar (Ctrl+\\)' : 'Collapse sidebar (Ctrl+\\)'}
          aria-label={isRailOnly ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!isRailOnly}
          className="hidden md:flex items-center justify-center absolute top-[22px] -right-[2px] translate-x-1/2 z-[60] w-[26px] h-[26px] rounded-full bg-[#F7F6F2] border-[1.5px] border-[#d3dfec] shadow-[0_2px_6px_rgba(19,41,75,0.18)] text-[#163252] hover:border-[#1B365D] hover:bg-[#EEF3F9] hover:text-[#13294B] hover:scale-[1.08] active:scale-95 transition-[border-color,background-color,color,transform,box-shadow] duration-200 cursor-pointer"
        >
          <ChevronRight
            size={15}
            strokeWidth={2.25}
            className={`transition-transform duration-[260ms] ease-out ${
              isRailOnly ? 'rotate-0' : 'rotate-180'
            }`}
          />
        </button>

        {/* Top Header & Morphing Brand Card */}
        <div className="px-[12px] pt-3 pb-2.5 flex items-center justify-between gap-2 border-b border-[#2A4D77] shrink-0">
          <button
            type="button"
            onClick={() => {
              if (isRailOnly) {
                suppressHoverRef.current = false;
                onToggleDesktopCollapse();
              } else {
                brand.onHomeClick?.();
                onCloseMobile();
              }
            }}
            onMouseEnter={(e) => showRailTooltip(e, brand.title)}
            onMouseLeave={hideRailTooltip}
            aria-label={isRailOnly ? 'Expand sidebar' : `${brand.title} Home`}
            className={`relative flex items-center rounded-xl bg-[#10253E] border border-[#2A4D77] hover:border-[#7DD3FC]/55 text-left transition-[width,height,padding,transform,box-shadow] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-95 overflow-hidden cursor-pointer ${
              isRailOnly
                ? 'w-[44px] h-[44px] p-0.5 justify-center'
                : 'flex-1 h-[84px] px-1 py-0.5'
            }`}
          >
            {/* Compact square monogram/crest for collapsed rail */}
            <div
              className={`absolute inset-0 flex items-center justify-center transition-[opacity,transform] duration-200 ${
                isRailOnly
                  ? 'opacity-100 scale-100 delay-75'
                  : 'opacity-0 scale-75 pointer-events-none'
              }`}
            >
              {brand.logoSrc ? (
                <img
                  src={brand.logoSrc}
                  alt={brand.title}
                  className="w-9 h-9 rounded-lg object-cover ring-1 ring-white/15"
                />
              ) : (
                <span className="w-9 h-9 rounded-lg bg-[#214266] text-[#F8FAFC] font-bold text-sm flex items-center justify-center">
                  {brand.monogram}
                </span>
              )}
            </div>

            {/* Full brand card for expanded drawer */}
            <div
              className={`flex items-center gap-2 md:gap-2.5 w-full px-1.5 md:px-2 transition-[opacity,transform] duration-200 ${
                isRailOnly
                  ? 'opacity-0 scale-90 pointer-events-none'
                  : 'opacity-100 scale-100 delay-[40ms]'
              }`}
            >
              {brand.logoSrc ? (
                <img
                  src={brand.logoSrc}
                  alt={brand.title}
                  className="w-9 h-9 md:w-11 md:h-11 rounded-xl object-cover shrink-0 shadow-sm ring-1 ring-white/15 bg-[#163252]"
                />
              ) : (
                <span className="w-9 h-9 md:w-11 md:h-11 rounded-xl bg-[#214266] text-[#F8FAFC] font-bold text-base flex items-center justify-center shrink-0">
                  {brand.monogram}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <span className="font-bold text-white text-[13px] md:text-[13.5px] leading-tight block truncate math-serif">
                  {brand.title}
                </span>
                {brand.subtitle && (
                  <span className="text-[11px] text-sky-200/80 block truncate teacher-handwriting mt-0.5">
                    {brand.subtitle}
                  </span>
                )}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="md:hidden w-8 h-8 rounded-xl bg-[#10253E] border border-[#2A4D77] text-sky-100/80 hover:text-white hover:border-white/30 flex items-center justify-center transition shrink-0"
          >
            <X size={17} strokeWidth={2} />
          </button>
        </div>

        {/* Scrollable Navigation */}
        <nav
          className={`flex-1 overflow-y-auto overflow-x-hidden py-3 px-[12px] space-y-1 ${
            isRailOnly
              ? '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
              : '[scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.15)_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-white/15 [&::-webkit-scrollbar-thumb]:hover:bg-white/30 [&::-webkit-scrollbar-thumb]:rounded-full'
          }`}
        >
          {sections.map((section, sectionIdx) => (
            <div key={section.id} className={sectionIdx > 0 ? 'pt-2' : ''}>
              {section.title && (
                <div className="h-6 flex items-center relative mb-1">
                  <div
                    aria-hidden="true"
                    className={`inset-x-1 h-px bg-[#2A4D77] transition-opacity duration-200 absolute ${
                      isRailOnly ? 'opacity-100' : 'opacity-0 pointer-events-none'
                    }`}
                  />
                  <span
                    className={`px-3 text-[10px] font-black uppercase tracking-widest text-sky-200/70 ${LABEL_TRANSITION} ${labelStateClass}`}
                  >
                    {section.title}
                  </span>
                </div>
              )}

              <div className="space-y-1">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = Boolean(item.isActive);
                  const pillStateClass = isActive
                    ? 'bg-[rgba(125,211,252,0.16)] border border-[rgba(125,211,252,0.42)] text-[#FFFFFF] font-bold shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                    : 'border border-transparent text-[#DCE6F0]/85 hover:bg-white/[0.08] hover:text-[#FFFFFF]';

                  if (item.kind === 'link') {
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          hideRailTooltip();
                          item.onClick();
                          onCloseMobile();
                        }}
                        onMouseEnter={(e) => {
                          showRailTooltip(e, item.tooltip || item.label);
                          item.onMouseEnter?.();
                        }}
                        onMouseLeave={hideRailTooltip}
                        onFocus={() => item.onFocus?.()}
                        className={`group flex items-center h-10 rounded-full text-left cursor-pointer ${PILL_TRANSITION} ${
                          isRailOnly ? 'w-[44px]' : 'w-full pr-3'
                        } ${pillStateClass}`}
                      >
                        <span className="relative w-[44px] h-10 shrink-0 flex items-center justify-center">
                          <Icon
                            size={20}
                            strokeWidth={1.85}
                            className={`transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105 ${
                              isActive
                                ? 'text-[#7DD3FC]'
                                : 'text-[#9BB5CE] group-hover:text-[#FFFFFF]'
                            }`}
                          />
                          {isRailOnly && item.showDotWhenCollapsed && (
                            <span
                              className={`absolute top-2 right-2 w-2 h-2 rounded-full ring-2 ring-[#163252] ${
                                item.dotColorClass || 'bg-amber-400'
                              }`}
                            />
                          )}
                        </span>

                        <span className={`flex items-center flex-1 min-w-0 gap-2 ${LABEL_TRANSITION} ${labelStateClass}`}>
                          <span className="text-[12.5px] truncate flex-1">{item.label}</span>
                          {item.badgeText && (
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold shrink-0 ${
                                item.badgeTone === 'warning'
                                  ? 'bg-amber-400/20 text-amber-200 border border-amber-400/35'
                                  : item.badgeTone === 'accent'
                                  ? 'bg-[#7DD3FC]/20 text-sky-200 border border-[#7DD3FC]/40'
                                  : 'bg-white/10 text-sky-100/80'
                              }`}
                            >
                              {item.badgeText}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  }

                  return (
                    <div key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          if (isRailOnly) {
                            hideRailTooltip();
                            if (item.onCollapsedClick) {
                              item.onCollapsedClick();
                              onCloseMobile();
                            } else {
                              suppressHoverRef.current = false;
                              onToggleDesktopCollapse();
                              if (!item.isOpen) item.onToggleOpen();
                            }
                          } else {
                            item.onToggleOpen();
                          }
                        }}
                        onMouseEnter={(e) => {
                          showRailTooltip(e, item.tooltip || item.label);
                          item.onMouseEnter?.();
                        }}
                        onMouseLeave={hideRailTooltip}
                        onFocus={() => item.onFocus?.()}
                        aria-expanded={isRailOnly ? undefined : item.isOpen}
                        className={`group flex items-center h-10 rounded-full text-left cursor-pointer ${PILL_TRANSITION} ${
                          isRailOnly ? 'w-[44px]' : 'w-full pr-3'
                        } ${pillStateClass}`}
                      >
                        <span className="relative w-[44px] h-10 shrink-0 flex items-center justify-center">
                          <Icon
                            size={20}
                            strokeWidth={1.85}
                            className={`transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105 ${
                              isActive
                                ? 'text-[#7DD3FC]'
                                : 'text-[#9BB5CE] group-hover:text-[#FFFFFF]'
                            }`}
                          />
                          {isRailOnly && item.showDotWhenCollapsed && (
                            <span
                              className={`absolute top-2 right-2 w-2 h-2 rounded-full ring-2 ring-[#163252] ${
                                item.dotColorClass || 'bg-amber-400'
                              }`}
                            />
                          )}
                          {isRailOnly && (
                            <span className="absolute bottom-2 right-2 w-[4.5px] h-[4.5px] rounded-full bg-[#9BB5CE]" />
                          )}
                        </span>

                        <span className={`flex items-center flex-1 min-w-0 gap-2 ${LABEL_TRANSITION} ${labelStateClass}`}>
                          <span className="text-[12.5px] truncate flex-1">{item.label}</span>
                          {item.badgeText && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/10 text-sky-100/80 font-medium shrink-0">
                              {item.badgeText}
                            </span>
                          )}
                          <ChevronDown
                            size={14}
                            className={`text-sky-200/70 shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                              item.isOpen ? 'rotate-180' : 'rotate-0'
                            }`}
                          />
                        </span>
                      </button>

                      {/* 60fps CSS Grid Accordion */}
                      <div
                        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          item.isOpen && !isRailOnly
                            ? 'grid-rows-[1fr] opacity-100'
                            : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                        }`}
                      >
                        <div className="overflow-hidden">
                          <div className="border-l-2 border-[#2A4D77] ml-[21px] pl-4 my-1 space-y-0.5">
                            {item.children.map((sub) => {
                              const SubIcon = sub.icon;
                              return (
                                <button
                                  key={sub.id}
                                  type="button"
                                  onClick={() => {
                                    sub.onClick();
                                    onCloseMobile();
                                  }}
                                  onMouseEnter={() => sub.onMouseEnter?.()}
                                  onFocus={() => sub.onFocus?.()}
                                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-[12px] transition-colors duration-150 cursor-pointer ${
                                    sub.isActive
                                      ? 'bg-[rgba(125,211,252,0.16)] text-[#FFFFFF] font-bold border border-[rgba(125,211,252,0.4)]'
                                      : 'text-[#DCE6F0]/85 hover:bg-white/[0.08] hover:text-[#FFFFFF] border border-transparent'
                                  }`}
                                >
                                  {SubIcon ? (
                                    <SubIcon
                                      size={14}
                                      className={`shrink-0 ${
                                        sub.isActive ? 'text-[#7DD3FC]' : 'text-[#9BB5CE]'
                                      }`}
                                    />
                                  ) : sub.leadingText ? (
                                    <span
                                      className="w-5 h-5 rounded-md flex items-center justify-center text-[11px] font-serif font-extrabold shrink-0 bg-white/10 text-sky-100"
                                      style={
                                        sub.leadingColor
                                          ? {
                                              backgroundColor: `${sub.leadingColor}30`,
                                              color: '#F8FAFC',
                                            }
                                          : undefined
                                      }
                                    >
                                      {sub.leadingText}
                                    </span>
                                  ) : null}
                                  <span className="truncate">{sub.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {section.notice && !isRailOnly && (
                <div className="mt-2 px-3 py-2 rounded-xl bg-[#10253E] border border-[#2A4D77] text-[11px] text-amber-200/90 leading-relaxed">
                  {section.notice}
                </div>
              )}
            </div>
          ))}

          {/* Optional collapsible promo / contact card */}
          {promoCard && (
            <div className="pt-2">
              <div
                className={`rounded-2xl bg-[#10253E] border border-[#2A4D77] overflow-hidden transition-all duration-200 ${
                  isRailOnly ? 'mx-auto w-[44px]' : 'w-full'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (isRailOnly) {
                      suppressHoverRef.current = false;
                      onToggleDesktopCollapse();
                      setPromoOpen(true);
                    } else {
                      setPromoOpen((v) => !v);
                    }
                  }}
                  onMouseEnter={(e) => showRailTooltip(e, promoCard.title)}
                  onMouseLeave={hideRailTooltip}
                  aria-expanded={isRailOnly ? undefined : promoOpen}
                  className="group flex items-center w-full h-10 text-left cursor-pointer hover:bg-white/[0.04] transition-colors"
                >
                  <span className="relative w-[44px] h-10 shrink-0 flex items-center justify-center">
                    {PromoIcon ? (
                      <PromoIcon
                        size={18}
                        strokeWidth={1.85}
                        className="text-[#7DD3FC] transition-transform duration-200 group-hover:scale-105"
                      />
                    ) : (
                      <span className="w-2 h-2 rounded-full bg-[#7DD3FC]" />
                    )}
                  </span>
                  <span className={`flex items-center flex-1 min-w-0 pr-3 gap-2 ${LABEL_TRANSITION} ${labelStateClass}`}>
                    <span className="text-[12px] font-semibold text-white truncate flex-1">
                      {promoCard.title}
                    </span>
                    <ChevronDown
                      size={14}
                      className={`text-sky-200/70 shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        promoOpen ? 'rotate-180' : 'rotate-0'
                      }`}
                    />
                  </span>
                </button>
                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    promoOpen && !isRailOnly
                      ? 'grid-rows-[1fr] opacity-100'
                      : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="px-3 pb-3 pt-1 text-[11px] text-sky-100/80 border-t border-[#2A4D77]">
                      {promoCard.content}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </nav>

        {/* Footer User Profile + Action */}
        <div className="bg-[#10253E] border-t border-[#2A4D77] px-[12px] py-3 shrink-0 space-y-2">
          {footer.user && (
            <div className="flex items-center h-10">
              <span className="relative w-[44px] h-10 shrink-0 flex items-center justify-center">
                <span className="w-8 h-8 rounded-full bg-[#214266] border border-[#365D8A] flex items-center justify-center text-white text-xs font-bold">
                  {footer.user.initials}
                </span>
              </span>
              <div className={`flex-1 min-w-0 pr-2 ${LABEL_TRANSITION} ${labelStateClass}`}>
                <p className="text-xs font-semibold text-white truncate">{footer.user.fullName}</p>
                {footer.user.subtitle && (
                  <p className="text-[11px] text-sky-200/70 truncate">{footer.user.subtitle}</p>
                )}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              hideRailTooltip();
              footer.action.onClick();
            }}
            onMouseEnter={(e) => showRailTooltip(e, footer.action.label)}
            onMouseLeave={hideRailTooltip}
            className={`group flex items-center h-10 rounded-full text-left cursor-pointer ${PILL_TRANSITION} ${
              isRailOnly ? 'w-[44px]' : 'w-full pr-3'
            } ${
              footer.action.tone === 'danger'
                ? 'border border-transparent text-rose-300 hover:bg-rose-500/15 hover:text-rose-200'
                : 'border border-transparent text-slate-300 hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            <span className="relative w-[44px] h-10 shrink-0 flex items-center justify-center">
              <FooterActionIcon
                size={20}
                strokeWidth={1.85}
                className="transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105"
              />
            </span>
            <span className={`text-[12.5px] font-medium ${LABEL_TRANSITION} ${labelStateClass}`}>
              {footer.action.label}
            </span>
          </button>
        </div>
      </aside>
    </>
  );
}
