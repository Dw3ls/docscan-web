# DocScan Web Design System

## Design Read
Reading this as: client-side mobile-first document scanner web app for students and office workers, in a tactile "Archival Paper Desk & Optical Viewfinder" style, dial **ENERGY 2 / RHYTHM 2 / MOTION 1**.

## Identity Motif & Composition
- **Optical Viewfinder Corners (`.optical-frame`):** Crisp 4-corner L-shaped registration brackets drawn with CSS gradients using `--accent`. This motif echoes physical 4-point paper scanning without decorative noise.
- **Tactile Paper-on-Mat (`.paper-sheet`):** Document thumbnails sit on a warm recessed mat (`--mat`) inside crisp white sheets with delicate archival shadows, separating physical paper content from app chrome in both Light and Dark themes.
- **Accent Discipline:** `--accent` is reserved for primary CTAs (`Buat PDF`, `Ekspor PDF`, `Simpan`, `Kamera Langsung`), active states, focus rings, and optical corner brackets. Secondary action icons remain neutral (`--ink-muted` / `--ink`).

## Color Tokens
Maximum 2 neutral surfaces + 1 deliberate optical teal accent + semantic danger/warn states. All body and interactive text meets WCAG AA (`>= 4.5:1`).

| Token | Light ("Meja Kertas") | Dark ("Ruang Gelap") | Role |
| :--- | :--- | :--- | :--- |
| `--desk` | `#F4F3EE` | `#0E1116` | App background canvas (warm paper desk / darkroom) |
| `--surface` | `#FFFFFF` | `#161B22` | Headers, cards, modals, bottom bars |
| `--mat` | `#EAE8E1` | `#1F2630` | Recessed thumbnail stage, control trays |
| `--ink` | `#14181F` | `#F3F4F6` | Primary text (17.5:1 on light surface, 15.8:1 on dark surface) |
| `--ink-muted` | `#4A5565` | `#A3B0C2` | Secondary text and neutral action icons (7.4:1 light, 7.6:1 dark) |
| `--line` | `#DCD9CF` | `#2A323E` | Subtle structural dividers |
| `--line-strong` | `#87909C` | `#586577` | Form control and secondary button borders (`>= 3:1` non-text contrast) |
| `--accent` | `#0B6E65` | `#2DD4BF` | Primary action fill, focus ring, optical brackets |
| `--accent-hover` | `#08544D` | `#5EEAD4` | Hover/active state for primary CTA |
| `--on-accent` | `#FFFFFF` | `#072B27` | Text on accent fill (6.0:1 light, 8.6:1 dark) |
| `--accent-soft` | `#E5F3F1` | `#102F2C` | Selected options and active progress banners |
| `--accent-ink` | `#074741` | `#7CE8DA` | Text on `--accent-soft` (8.9:1 light, 9.8:1 dark) |
| `--danger` | `#B91C1C` | `#DC2626` | Destructive CTA fill |
| `--danger-soft` | `#FEF2F2` | `#2C1316` | Error banner background |
| `--danger-line` | `#FECACA` | `#7F1D1D` | Error banner border |
| `--danger-ink` | `#991B1B` | `#FCA5A5` | Error text and destructive icon button |
| `--warn-soft` | `#FFFBEB` | `#2A210B` | Offline banner background |
| `--warn-line` | `#FCD34D` | `#854D0E` | Offline banner border |
| `--warn-ink` | `#78350F` | `#FDE68A` | Offline banner text |

## Typography
- **UI & Headings:** `Plus Jakarta Sans` (humanist geometric Indonesian-born sans, clear legibility at compact mobile sizes and crisp heading rhythm). Falls back cleanly to `system-ui` when offline before font cache.
- **Scanner Telemetry (`font-mono tabular-nums`):** `IBM Plex Mono` strictly for numeric precision metadata: page indices (`01`, `02`), counts (`04 hal`), file sizes (`1,4 MB`), and brightness/contrast offsets (`+12`). Never used for large headings.

## Radii, Elevation & Motion
- **Radii:** Cards and modals use `12px-16px` (`rounded-xl` / `rounded-2xl`); inputs and action buttons use `8px-12px` (`rounded-lg` / `rounded-xl`); physical paper thumbnails keep sharp archival corners (`2px-3px`). Avoid pill-everything styling.
- **Elevation:** Flat bordered chrome with shadow reserved strictly for floating dialogs/bottom sheets and `.paper-sheet` thumbnails lifting slightly off the mat.
- **Motion (`MOTION 1`):** Snappy color/opacity press states (`120-150ms`) with zero infinite bounces or decorative pulses. Non-essential motion halts under `prefers-reduced-motion: reduce`.

## Decision Reasons (R-31)
- **Why warm desk `#F4F3EE` + optical teal `#0B6E65`?** Warm desk tones frame scanned white paper sheets clearly instead of blending paper into stark white, while deep optical teal evokes precision scanner glass rather than generic SaaS blue-purple.
- **Why full Light + Dark themes?** Students and office workers scan in bright rooms and dimly lit bedsides; a persistent toggle keeps both environments comfortable without harsh glare.
- **Why bottom sheet for source picker?** Single-hand thumb reach on phones beats a centered floating modal and removes nested icon squares.
- **Why asymmetric Scan Intake Desk empty state?** Splits explanation/CTA from a tactile interactive drop tray so desktop users immediately discover drag-drop and paste (`Ctrl+V`).
