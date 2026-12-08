import React from 'react';
import type { BannerSeasonPreset, SeasonalSiteTheme } from '../../types/store';

export type ResolvedSeasonalTheme =
  | 'none'
  | 'natal'
  | 'pascoa'
  | 'black-friday'
  | 'verao'
  | 'carnaval'
  | 'namorados';

export function resolveActiveSeasonalTheme(
  settingTheme?: SeasonalSiteTheme,
  activeBannerPreset?: BannerSeasonPreset
): ResolvedSeasonalTheme {
  if (settingTheme === 'none') return 'none';
  if (!settingTheme || settingTheme === 'auto') {
    if (
      activeBannerPreset === 'natal' ||
      activeBannerPreset === 'pascoa' ||
      activeBannerPreset === 'black-friday' ||
      activeBannerPreset === 'verao' ||
      activeBannerPreset === 'carnaval' ||
      activeBannerPreset === 'namorados'
    ) {
      return activeBannerPreset;
    }
    return 'none';
  }
  return settingTheme;
}

const PARTICLE_SEEDS = Array.from({ length: 34 }, (_, i) => ({
  id: i,
  left: ((i * 29 + 7) % 94) + 3,
  duration: 7.5 + ((i * 3.7) % 7),
  delay: -((i * 1.15) % 10),
  size: 16 + ((i * 5) % 16),
  sway: (i % 2 === 0 ? 1 : -1) * (18 + ((i * 9) % 28)),
  variant: i % 4,
}));

export const SeasonalAtmosphereOverlay: React.FC<{
  theme: ResolvedSeasonalTheme;
  intensity?: 'subtle' | 'festive';
}> = ({ theme, intensity = 'festive' }) => {
  if (theme === 'none') return null;

  const count = intensity === 'festive' ? 32 : 16;
  const particles = PARTICLE_SEEDS.slice(0, count);

  return (
    <>
      {/* Drifting Full-Screen Particles */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-30 overflow-hidden select-none print:hidden"
      >
        {particles.map((p) => (
          <div
            key={p.id}
            className="absolute -top-10 animate-seasonal-fall"
            style={
              {
                left: `${p.left}%`,
                animationDuration: `${p.duration}s`,
                animationDelay: `${p.delay}s`,
                '--sway-x': `${p.sway}px`,
              } as React.CSSProperties
            }
          >
            {theme === 'natal' && (
              <svg
                width={p.size}
                height={p.size}
                viewBox="0 0 28 28"
                fill="none"
                style={{ filter: 'drop-shadow(0 2px 4px rgba(30, 58, 138, 0.35))' }}
              >
                {p.variant === 0 ? (
                  <g>
                    <circle cx="14" cy="14" r="6.5" fill="#FFFFFF" stroke="#60A5FA" strokeWidth="1.6" />
                    <circle cx="14" cy="14" r="2.5" fill="#BAE6FD" />
                  </g>
                ) : (
                  <g>
                    <path
                      d="M14 2v24M5.5 5.5l17 17M2 14h24M5.5 22.5l17-17M11.5 4.5L14 7l2.5-2.5M11.5 23.5L14 21l2.5 2.5M4.5 11.5L7 14l-2.5 2.5M23.5 11.5L21 14l2.5 2.5"
                      stroke="#2563EB"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                      opacity="0.35"
                    />
                    <path
                      d="M14 2v24M5.5 5.5l17 17M2 14h24M5.5 22.5l17-17M11.5 4.5L14 7l2.5-2.5M11.5 23.5L14 21l2.5 2.5M4.5 11.5L7 14l-2.5 2.5M23.5 11.5L21 14l2.5 2.5"
                      stroke="#FFFFFF"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                    />
                  </g>
                )}
              </svg>
            )}

            {theme === 'pascoa' && (
              <svg
                width={p.size}
                height={p.size + 4}
                viewBox="0 0 22 26"
                fill="none"
                style={{ filter: 'drop-shadow(0 2px 3px rgba(88, 28, 135, 0.25))' }}
              >
                <path
                  d="M11 2C6.8 2 3.2 9 3.2 15.2a7.8 7.8 0 0 0 15.6 0C18.8 9 15.2 2 11 2Z"
                  fill={['#F472B6', '#34D399', '#A78BFA', '#FBBF24'][p.variant]}
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />
                <path
                  d="M4.5 13.5l3.2-2.2 3.3 2.2 3.3-2.2 3.2 2.2"
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            )}

            {theme === 'black-friday' && (
              <svg
                width={p.size}
                height={p.size}
                viewBox="0 0 24 24"
                fill="none"
                style={{ filter: 'drop-shadow(0 1px 4px rgba(202, 138, 4, 0.45))' }}
              >
                <path
                  d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8L12 2Z"
                  fill={p.variant % 2 === 0 ? '#FACC15' : '#D97706'}
                />
              </svg>
            )}

            {theme === 'verao' && (
              <div
                className="rounded-full border-2 border-sky-400/70 bg-sky-200/45 shadow-xs"
                style={{ width: p.size * 0.9, height: p.size * 0.9 }}
              />
            )}

            {theme === 'carnaval' && (
              <div
                className="rounded-xs shadow-xs"
                style={{
                  width: p.size * 0.85,
                  height: p.size * 0.45,
                  backgroundColor: ['#EC4899', '#F59E0B', '#10B981', '#8B5CF6'][p.variant],
                  opacity: 0.9,
                }}
              />
            )}

            {theme === 'namorados' && (
              <svg
                width={p.size}
                height={p.size}
                viewBox="0 0 24 24"
                fill="none"
                style={{ filter: 'drop-shadow(0 2px 3px rgba(190, 18, 60, 0.3))' }}
              >
                <path
                  d="M12 20.5s-7.5-4.7-9.2-9C1.4 7.9 3.9 4.5 7.4 4.5c2 0 3.7 1.1 4.6 2.6.9-1.5 2.6-2.6 4.6-2.6 3.5 0 6 3.4 4.6 7-1.7 4.3-9.2 9-9.2 9Z"
                  fill={p.variant % 2 === 0 ? '#FB7185' : '#E11D48'}
                  opacity="0.82"
                />
              </svg>
            )}
          </div>
        ))}
      </div>

      {/* Bottom Corner Festive Framing (Desktop only, completely non-blocking) */}
      {theme === 'natal' && intensity === 'festive' && (
        <div
          aria-hidden="true"
          className="hidden lg:flex fixed bottom-0 inset-x-0 justify-between pointer-events-none z-30 select-none print:hidden"
        >
          {/* Left Bottom Pine & Holly + Presents */}
          <svg width="160" height="120" viewBox="0 0 160 120" fill="none" className="opacity-95 drop-shadow-md">
            <path d="M0 120 Q45 95 110 120 Z" fill="#14532D" />
            <path d="M0 120 Q30 65 75 105 L0 120 Z" fill="#166534" />
            <path d="M0 90 Q40 40 55 95 L0 120 Z" fill="#15803D" />
            <circle cx="34" cy="88" r="5" fill="#DC2626" />
            <circle cx="44" cy="94" r="5" fill="#DC2626" />
            <circle cx="36" cy="99" r="5" fill="#EF4444" />
            <circle cx="62" cy="105" r="7" fill="#D4AF37" />
            <circle cx="60" cy="103" r="2" fill="#FEF08A" />
            {/* Small wrapped gift */}
            <rect x="8" y="88" width="26" height="24" rx="3" fill="#B91C1C" />
            <rect x="19" y="88" width="4" height="24" fill="#FACC15" />
            <rect x="8" y="98" width="26" height="4" fill="#FACC15" />
          </svg>

          {/* Right Bottom Pine & Holly + Candy Cane */}
          <svg width="160" height="120" viewBox="0 0 160 120" fill="none" className="opacity-95 drop-shadow-md">
            <path d="M160 120 Q115 95 50 120 Z" fill="#14532D" />
            <path d="M160 120 Q130 65 85 105 L160 120 Z" fill="#166534" />
            <path d="M160 90 Q120 40 105 95 L160 120 Z" fill="#15803D" />
            <circle cx="122" cy="90" r="5" fill="#DC2626" />
            <circle cx="112" cy="96" r="5" fill="#DC2626" />
            <circle cx="120" cy="101" r="5" fill="#EF4444" />
            <circle cx="96" cy="106" r="7" fill="#D4AF37" />
            <circle cx="94" cy="104" r="2" fill="#FEF08A" />
            <rect x="124" y="86" width="26" height="26" rx="3" fill="#15803D" stroke="#D4AF37" strokeWidth="1.5" />
            <rect x="135" y="86" width="4" height="26" fill="#EF4444" />
            <rect x="124" y="97" width="26" height="4" fill="#EF4444" />
          </svg>
        </div>
      )}

      {theme === 'pascoa' && intensity === 'festive' && (
        <div
          aria-hidden="true"
          className="hidden lg:flex fixed bottom-0 inset-x-0 justify-between pointer-events-none z-30 select-none print:hidden"
        >
          <svg width="150" height="110" viewBox="0 0 150 110" fill="none" className="drop-shadow-md">
            <path d="M0 110 Q45 78 95 110 Z" fill="#22C55E" opacity="0.85" />
            <path d="M0 110 Q25 65 55 110 Z" fill="#16A34A" />
            {/* Egg 1 */}
            <path d="M32 62C22 62 15 76 15 88a17 17 0 0 0 34 0c0-12-7-26-17-26Z" fill="#DDD6FE" stroke="#7C3AED" strokeWidth="2" />
            <path d="M17 85l5-4 5 4 5-4 5 4 5-4 5 4" stroke="#EC4899" strokeWidth="2.5" strokeLinecap="round" />
            {/* Egg 2 */}
            <path d="M62 72C54 72 48 83 48 92a14 14 0 0 0 28 0c0-9-6-20-14-20Z" fill="#FDE68A" stroke="#D97706" strokeWidth="2" />
            <circle cx="57" cy="89" r="2.5" fill="#10B981" />
            <circle cx="67" cy="92" r="2.5" fill="#EC4899" />
          </svg>

          <svg width="150" height="110" viewBox="0 0 150 110" fill="none" className="drop-shadow-md">
            <path d="M150 110 Q105 78 55 110 Z" fill="#22C55E" opacity="0.85" />
            <path d="M150 110 Q125 65 95 110 Z" fill="#16A34A" />
            {/* Bunny peeking */}
            <ellipse cx="112" cy="52" rx="7" ry="20" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.8" transform="rotate(-10 112 52)" />
            <ellipse cx="112" cy="53" rx="3.5" ry="13" fill="#FBCFE8" transform="rotate(-10 112 53)" />
            <ellipse cx="132" cy="52" rx="7" ry="20" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.8" transform="rotate(10 132 52)" />
            <ellipse cx="132" cy="53" rx="3.5" ry="13" fill="#FBCFE8" transform="rotate(10 132 53)" />
            <circle cx="122" cy="84" r="21" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.8" />
            <circle cx="115" cy="80" r="2.4" fill="#1E293B" />
            <circle cx="129" cy="80" r="2.4" fill="#1E293B" />
            <ellipse cx="122" cy="86" rx="3" ry="2" fill="#F472B6" />
          </svg>
        </div>
      )}
    </>
  );
};

export const SeasonalHeaderOrnaments: React.FC<{
  theme: ResolvedSeasonalTheme;
}> = ({ theme }) => {
  if (theme === 'none') return null;

  const strandLightsNatal = [
    '#EF4444',
    '#FACC15',
    '#22C55E',
    '#F97316',
    '#EF4444',
    '#38BDF8',
    '#22C55E',
    '#FACC15',
  ];
  const strandLightsPascoa = ['#F472B6', '#34D399', '#FBBF24', '#A78BFA'];
  const strandLightsCarnaval = ['#EC4899', '#FACC15', '#10B981', '#8B5CF6', '#06B6D4'];

  const renderLightStrand = (colors: string[]) => (
    <div className="relative flex items-center justify-between w-full px-3 sm:px-6 -mt-0.5">
      {Array.from({ length: 24 }, (_, i) => (
        <span
          key={i}
          className="w-2.5 h-2.5 rounded-full animate-seasonal-twinkle border border-white/40"
          style={{
            backgroundColor: colors[i % colors.length],
            boxShadow: `0 0 10px 2px ${colors[i % colors.length]}`,
            animationDelay: `${(i % 6) * 0.28}s`,
          }}
        />
      ))}
    </div>
  );

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-full z-30 overflow-visible select-none print:hidden"
    >
      {/* Lush Continuous Garland / Festoon for Christmas */}
      {theme === 'natal' && (
        <>
          <div className="w-full overflow-hidden -mt-1">
            <svg
              viewBox="0 0 1200 44"
              preserveAspectRatio="none"
              className="w-full h-7 sm:h-9 drop-shadow-md"
            >
              {/* Garland Swags across the entire top bar */}
              <path
                d="M0,4 Q150,36 300,6 Q450,36 600,6 Q750,36 900,6 Q1050,36 1200,4 L1200,0 L0,0 Z"
                fill="#14532D"
              />
              <path
                d="M0,2 Q150,30 300,3 Q450,30 600,3 Q750,30 900,3 Q1050,30 1200,2"
                stroke="#16A34A"
                strokeWidth="7"
                strokeDasharray="6 5"
                strokeLinecap="round"
                fill="none"
              />
              {/* Red Berries & Gold Ribbons on Swag Peaks */}
              {[300, 600, 900].map((cx) => (
                <g key={cx}>
                  <circle cx={cx - 8} cy={8} r="4" fill="#DC2626" />
                  <circle cx={cx + 8} cy={8} r="4" fill="#DC2626" />
                  <circle cx={cx} cy={12} r="4.5" fill="#EF4444" />
                  <circle cx={cx} cy={5} r="3.5" fill="#FACC15" />
                </g>
              ))}
            </svg>
          </div>
          <div className="-mt-6 sm:-mt-7">{renderLightStrand(strandLightsNatal)}</div>

          {/* Left & Right Large Hanging Christmas Wreaths / Baubles + Bows */}
          <div className="max-w-7xl mx-auto px-1 sm:px-4 flex justify-between items-start -mt-1">
            {/* Left Guirlanda + Bolas */}
            <svg
              width="120"
              height="108"
              viewBox="0 0 120 108"
              className="animate-seasonal-sway drop-shadow-lg w-20 sm:w-28 h-auto"
            >
              {/* Hanging Red Bauble */}
              <line x1="28" y1="0" x2="28" y2="30" stroke="#FACC15" strokeWidth="2" />
              <rect x="23" y="28" width="10" height="5" rx="1.5" fill="#D4AF37" />
              <circle cx="28" cy="52" r="20" fill="#DC2626" stroke="#991B1B" strokeWidth="1.5" />
              <ellipse cx="21" cy="44" rx="5" ry="7" fill="#FCA5A5" opacity="0.55" transform="rotate(-20 21 44)" />
              <path d="M10 54 Q28 62 46 54" stroke="#FACC15" strokeWidth="2.5" fill="none" />

              {/* Hanging Gold Bauble */}
              <line x1="68" y1="0" x2="68" y2="44" stroke="#FACC15" strokeWidth="2" />
              <rect x="64" y="42" width="8" height="4.5" rx="1" fill="#B45309" />
              <circle cx="68" cy="62" r="15" fill="#EAB308" stroke="#A16207" strokeWidth="1.5" />
              <path
                d="M68 53l2.1 4.8 5.2.5-3.9 3.4 1.2 5.1-4.6-2.7-4.6 2.7 1.2-5.1-3.9-3.4 5.2-.5L68 53Z"
                fill="#FEF9C3"
              />

              {/* Red Bow at top */}
              <path d="M28 10 C18 2 14 14 28 14 C42 14 38 2 28 10 Z" fill="#EF4444" stroke="#991B1B" strokeWidth="1" />
              <circle cx="28" cy="11" r="3.5" fill="#B91C1C" />
            </svg>

            {/* Right Guirlanda (Wreath) + Bola Verde */}
            <svg
              width="120"
              height="108"
              viewBox="0 0 120 108"
              className="animate-seasonal-sway drop-shadow-lg w-20 sm:w-28 h-auto"
              style={{ animationDelay: '0.9s' }}
            >
              {/* Hanging Emerald Bauble */}
              <line x1="48" y1="0" x2="48" y2="42" stroke="#FACC15" strokeWidth="2" />
              <rect x="44" y="40" width="8" height="4.5" rx="1" fill="#D4AF37" />
              <circle cx="48" cy="60" r="15" fill="#16A34A" stroke="#14532D" strokeWidth="1.5" />
              <circle cx="43" cy="54" r="4" fill="#86EFAC" opacity="0.55" />

              {/* Mini Christmas Wreath (Guirlanda!) */}
              <line x1="88" y1="0" x2="88" y2="16" stroke="#D4AF37" strokeWidth="2" />
              <circle cx="88" cy="42" r="24" fill="none" stroke="#15803D" strokeWidth="11" />
              <circle cx="88" cy="42" r="24" fill="none" stroke="#22C55E" strokeWidth="4" strokeDasharray="5 6" />
              {/* Wreath Berries */}
              <circle cx="71" cy="30" r="3" fill="#EF4444" />
              <circle cx="105" cy="34" r="3" fill="#EF4444" />
              <circle cx="73" cy="54" r="3" fill="#FACC15" />
              <circle cx="103" cy="52" r="3" fill="#EF4444" />
              {/* Wreath Bow */}
              <path d="M88 20 C76 10 72 24 88 24 C104 24 100 10 88 20 Z" fill="#DC2626" />
              <path d="M86 24 L80 35 M90 24 L96 35" stroke="#DC2626" strokeWidth="3.5" strokeLinecap="round" />
              <circle cx="88" cy="21" r="3.5" fill="#FACC15" />
            </svg>
          </div>
        </>
      )}

      {/* Easter Garland + Eggs */}
      {theme === 'pascoa' && (
        <>
          <div className="w-full overflow-hidden -mt-1">
            <svg viewBox="0 0 1200 34" preserveAspectRatio="none" className="w-full h-6 sm:h-7 drop-shadow-sm">
              <path
                d="M0,4 Q150,28 300,5 Q450,28 600,5 Q750,28 900,5 Q1050,28 1200,4"
                stroke="#34D399"
                strokeWidth="4.5"
                fill="none"
              />
            </svg>
          </div>
          <div className="-mt-5">{renderLightStrand(strandLightsPascoa)}</div>
          <div className="max-w-7xl mx-auto px-2 sm:px-6 flex justify-between items-start -mt-1">
            <svg width="96" height="90" viewBox="0 0 96 90" className="animate-seasonal-sway drop-shadow-md w-16 sm:w-24 h-auto">
              <line x1="34" y1="0" x2="34" y2="26" stroke="#C084FC" strokeWidth="2" />
              <ellipse cx="27" cy="22" rx="4" ry="11" fill="#FBCFE8" stroke="#EC4899" strokeWidth="1.5" transform="rotate(-12 27 22)" />
              <ellipse cx="41" cy="22" rx="4" ry="11" fill="#FBCFE8" stroke="#EC4899" strokeWidth="1.5" transform="rotate(12 41 22)" />
              <path d="M34 30C24 30 16 44 16 57a18 18 0 0 0 36 0c0-13-8-27-18-27Z" fill="#DDD6FE" stroke="#7C3AED" strokeWidth="2" />
              <path d="M18 52h32M19 60h30" stroke="#EC4899" strokeWidth="3" />
              <circle cx="28" cy="56" r="2.2" fill="#FACC15" />
              <circle cx="40" cy="56" r="2.2" fill="#10B981" />
            </svg>
            <svg
              width="96"
              height="90"
              viewBox="0 0 96 90"
              className="animate-seasonal-sway drop-shadow-md w-16 sm:w-24 h-auto"
              style={{ animationDelay: '0.8s' }}
            >
              <line x1="62" y1="0" x2="62" y2="28" stroke="#10B981" strokeWidth="2" />
              <path d="M62 28C52 28 44 42 44 55a18 18 0 0 0 36 0c0-13-8-27-18-27Z" fill="#A7F3D0" stroke="#059669" strokeWidth="2" />
              <path d="M46 50l8-5 8 5 8-5 8 5" stroke="#F59E0B" strokeWidth="2.8" fill="none" strokeLinecap="round" />
              <circle cx="62" cy="60" r="4" fill="#EC4899" />
            </svg>
          </div>
        </>
      )}

      {/* Carnival Festive Bunting */}
      {theme === 'carnaval' && (
        <>
          <div className="w-full overflow-hidden -mt-0.5">
            <svg viewBox="0 0 1200 42" preserveAspectRatio="none" className="w-full h-8 drop-shadow-sm">
              {Array.from({ length: 24 }, (_, i) => {
                const x = i * 50;
                const colors = ['#EC4899', '#FACC15', '#10B981', '#8B5CF6', '#06B6D4'];
                return (
                  <polygon
                    key={i}
                    points={`${x},0 ${x + 50},0 ${x + 25},34`}
                    fill={colors[i % colors.length]}
                    opacity="0.9"
                  />
                );
              })}
            </svg>
          </div>
          <div className="-mt-7">{renderLightStrand(strandLightsCarnaval)}</div>
        </>
      )}

      {/* Black Friday VIP Gold Trim */}
      {theme === 'black-friday' && (
        <div className="h-[3px] w-full bg-gradient-to-r from-amber-600/20 via-amber-400 to-amber-600/20 shadow-[0_0_12px_rgba(250,204,21,0.55)]" />
      )}

      {/* Summer Trim */}
      {theme === 'verao' && (
        <div className="h-[3px] w-full bg-gradient-to-r from-sky-400/40 via-amber-300 to-sky-400/40 shadow-[0_0_12px_rgba(56,189,248,0.45)]" />
      )}

      {/* Valentine's Day Garland + Hearts */}
      {theme === 'namorados' && (
        <>
          <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-rose-400 to-transparent" />
          <div className="max-w-7xl mx-auto px-3 sm:px-8 flex justify-between items-start">
            {[0, 1].map((idx) => (
              <svg
                key={idx}
                width="58"
                height="68"
                viewBox="0 0 58 68"
                className="animate-seasonal-sway drop-shadow-md -mt-0.5 w-11 sm:w-14 h-auto"
                style={{ animationDelay: `${idx * 0.7}s` }}
              >
                <line x1="29" y1="0" x2="29" y2="20" stroke="#FB7185" strokeWidth="1.8" />
                <path
                  d="M29 58s-15-9.2-18.2-17.4C8.2 33.4 13 27 20 27c3.8 0 7.1 2.1 9 5 1.9-2.9 5.2-5 9-5 7 0 11.8 6.4 9.2 13.6C44 48.8 29 58 29 58Z"
                  fill="#E11D48"
                  stroke="#FFF1F2"
                  strokeWidth="1.5"
                />
              </svg>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
