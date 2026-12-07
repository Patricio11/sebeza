/**
 * SebenzaStar - the house star. A four-point compass star, drawn for
 * Sebenza: straight edges, broad points, one clear mark.
 *
 * It replaces the stock "sparkles" cluster everywhere. That cluster has
 * become the universal "AI inside" badge, and on a talent register it
 * read as a template. The compass star ties to the Career Compass and
 * to finding direction, which is what the product is for.
 *
 * Built with lucide's own factory so it is a drop-in for any lucide
 * icon: same props (className, size, strokeWidth, aria-*), same stroke
 * style, and it satisfies the `LucideIcon` type used by the nav tables.
 */
import { createLucideIcon } from "lucide-react";

export const SebenzaStar = createLucideIcon("SebenzaStar", [
  [
    "path",
    {
      d: "M12 2.5 15 9 21.5 12 15 15 12 21.5 9 15 2.5 12 9 9Z",
      key: "sebenza-star-points",
    },
  ],
]);
