import { m, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState, type ReactNode, type UIEvent } from "react";

export interface AnimatedListProps<T> {
  items: T[];
  renderItem: (item: T, index: number, isSelected: boolean) => ReactNode;
  getKey?: (item: T, index: number) => string;
  onItemSelect?: (item: T, index: number) => void;
  selectedIndex?: number;
  onSelectedIndexChange?: (index: number) => void;
  showGradients?: boolean;
  enableArrowNavigation?: boolean;
  displayScrollbar?: boolean;
  className?: string;
  listClassName?: string;
  maxHeight?: string;
  ariaLabel?: string;
  itemIdPrefix?: string;
}

/**
 * AnimatedList (adapted from React Bits, MIT): staggered animated scrollable listbox with gradient masks
 * and keyboard/pointer sync using `m` for LazyMotion strict mode.
 */
export function AnimatedList<T>({
  items,
  renderItem,
  getKey,
  onItemSelect,
  selectedIndex: controlledIndex,
  onSelectedIndexChange,
  showGradients = true,
  enableArrowNavigation = false,
  displayScrollbar = true,
  className = "",
  listClassName = "",
  maxHeight = "360px",
  ariaLabel = "Results",
  itemIdPrefix = "rb-list-item",
}: AnimatedListProps<T>) {
  const reduce = useReducedMotion();
  const listRef = useRef<HTMLDivElement>(null);
  const [internalIndex, setInternalIndex] = useState(0);
  const [topGradientOpacity, setTopGradientOpacity] = useState(0);
  const [bottomGradientOpacity, setBottomGradientOpacity] = useState(0);
  const [keyboardNav, setKeyboardNav] = useState(false);

  const selectedIndex = controlledIndex !== undefined ? controlledIndex : internalIndex;

  const setSelectedIndex = useCallback(
    (next: number) => {
      if (controlledIndex === undefined) setInternalIndex(next);
      onSelectedIndexChange?.(next);
    },
    [controlledIndex, onSelectedIndexChange],
  );

  const updateGradients = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    setTopGradientOpacity(Math.min(scrollTop / 36, 1));
    const bottomDistance = scrollHeight - (scrollTop + clientHeight);
    setBottomGradientOpacity(scrollHeight <= clientHeight ? 0 : Math.min(bottomDistance / 36, 1));
  }, []);

  useEffect(() => {
    updateGradients(listRef.current);
  }, [items, updateGradients]);

  useEffect(() => {
    if (!enableArrowNavigation) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (items.length === 0) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setKeyboardNav(true);
        setSelectedIndex(Math.min(selectedIndex + 1, items.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setKeyboardNav(true);
        setSelectedIndex(Math.max(selectedIndex - 1, 0));
      } else if (e.key === "Enter" && selectedIndex >= 0 && selectedIndex < items.length) {
        e.preventDefault();
        onItemSelect?.(items[selectedIndex]!, selectedIndex);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enableArrowNavigation, items, selectedIndex, setSelectedIndex, onItemSelect]);

  useEffect(() => {
    const container = listRef.current;
    if (!container || selectedIndex < 0) return;
    const itemEl = container.querySelector<HTMLElement>(`[data-rb-index="${selectedIndex}"]`);
    if (itemEl) {
      itemEl.scrollIntoView({ block: "nearest", behavior: keyboardNav && !reduce ? "smooth" : "auto" });
    }
    setKeyboardNav(false);
  }, [selectedIndex, keyboardNav, reduce]);

  const handleScroll = (e: UIEvent<HTMLDivElement>) => {
    updateGradients(e.currentTarget);
  };

  return (
    <div className={`relative w-full ${className}`}>
      <div
        ref={listRef}
        role="listbox"
        aria-label={ariaLabel}
        onScroll={handleScroll}
        style={{ maxHeight }}
        className={`overflow-y-auto overscroll-contain ${displayScrollbar ? "" : "no-scrollbar"} ${listClassName}`}
      >
        {items.map((item, index) => {
          const isSelected = selectedIndex === index;
          const key = getKey ? getKey(item, index) : String(index);
          return (
            <m.div
              key={key}
              id={`${itemIdPrefix}-${index}`}
              role="option"
              aria-selected={isSelected}
              data-rb-index={index}
              initial={reduce ? false : { opacity: 0, y: 4, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: reduce ? 0 : 0.16, delay: reduce ? 0 : Math.min(index * 0.015, 0.15) }}
              onMouseEnter={() => setSelectedIndex(index)}
              onClick={() => onItemSelect?.(item, index)}
              className="cursor-pointer"
            >
              {renderItem(item, index, isSelected)}
            </m.div>
          );
        })}
      </div>

      {showGradients && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-6 transition-opacity duration-200"
            style={{
              opacity: topGradientOpacity,
              background: "linear-gradient(to bottom, var(--card), transparent)",
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-8 transition-opacity duration-200"
            style={{
              opacity: bottomGradientOpacity,
              background: "linear-gradient(to top, var(--card), transparent)",
            }}
          />
        </>
      )}
    </div>
  );
}

export default AnimatedList;
