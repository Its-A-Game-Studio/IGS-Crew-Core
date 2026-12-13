import { useState } from 'react';
import studioLogo from '../assets/images/igs-logo.png';
import { ArrowRight, Lock, LogOut, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useTheme } from '../context/ThemeContext';
import { SafeImage } from './SafeImage';

const HERO_SHOWCASE = [
  {
    id: 'block-03',
    code: 'DEL-STR-BLOCK-03',
    title: 'Delhi Street Corner Block',
    src: '/src/assets/images/Image1.webp',
    alt: 'DEL-STR-BLOCK-03 3D wireframe and PBR game-ready street block',
    tris: '28,450 tris',
    verts: '16,120 verts',
    textures: '2048×2048 PBR',
    dimensions: '32.4m × 14.8m × 16.2m',
    lod: 'LOD 0 · Game-Ready',
  },
  {
    id: 'modular-01',
    code: 'DELHI_STREET_MODULAR_01',
    title: 'Delhi Street Modular Set',
    src: '/src/assets/images/Image2.webp',
    alt: 'DELHI_STREET_MODULAR_01 3D wireframe and 4K PBR modular street set',
    tris: '38,420 tris',
    verts: '21,150 verts',
    textures: '4K PBR Modular',
    dimensions: '28.2m × 14.5m · 1:1 Metric',
    lod: 'LOD 0 · Game-Ready',
  },
] as const;

export function AuthGate() {
  const {
    accessState,
    firebaseUser,
    pendingInvite,
    actionError,
    loginWithGoogle,
    logout,
    acceptInvitation,
  } = useWorkspace();
  const { theme, toggleTheme } = useTheme();

  const [specialty, setSpecialty] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [activeShowcase, setActiveShowcase] = useState<string>(HERO_SHOWCASE[0].id);
  const featuredAsset = HERO_SHOWCASE.find((item) => item.id === activeShowcase) ?? HERO_SHOWCASE[0];

  if (accessState === 'loading') {
    return (
      <div className="flex-1 bg-[#F5F5F0] dark:bg-[#111110] flex items-center justify-center p-6">
        <div className="w-full max-w-sm border border-[#E5E5E5] dark:border-[#2D2D2A] bg-white dark:bg-[#1A1A18] p-8">
          <div className="font-ui text-sm font-bold tracking-[0.14em] text-[#171717] dark:text-[#F5F5F0] mb-3">
            MODELBOARD
          </div>
          <div className="h-1 w-full bg-[#E5E5E5] dark:bg-[#2D2D2A] overflow-hidden">
            <div className="h-full w-1/3 bg-[#171717] dark:bg-[#F5C542] animate-pulse" />
          </div>
          <p className="mt-4 text-xs text-neutral-500 dark:text-neutral-400 font-ui">
            Syncing workspace credentials...
          </p>
        </div>
      </div>
    );
  }

  if (accessState === 'pending_invite' && pendingInvite) {
    return (
      <div className="flex-1 bg-[#F5F5F0] dark:bg-[#111110] flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white dark:bg-[#1A1A18] border border-[#171717] dark:border-[#2D2D2A] p-8 md:p-10">
          <div className="flex items-center justify-between border-b border-[#E5E5E5] dark:border-[#2D2D2A] pb-4 mb-6">
            <span className="font-ui text-sm font-bold tracking-[0.14em] text-[#171717] dark:text-[#F5F5F0]">
              MODELBOARD
            </span>
            <span className="font-ui text-xs text-neutral-600 dark:text-neutral-400">
              Invited as {pendingInvite.role === 'manager' ? 'Manager' : '3D Modeler'}
            </span>
          </div>

          <h1 className="font-hand text-4xl font-semibold text-[#171717] dark:text-[#F5F5F0] mb-2">
            You&apos;re invited to the studio
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed mb-6">
            {pendingInvite.invitedByName} invited{' '}
            <span className="font-medium text-[#171717] dark:text-[#F5F5F0]">
              {firebaseUser?.email}
            </span>{' '}
            to join MODELBOARD as a{' '}
            <span className="font-medium text-[#171717] dark:text-[#F5F5F0]">
              {pendingInvite.role === 'manager' ? 'Manager' : '3D Modeler'}
            </span>
            .
          </p>

          <label className="block mb-6">
            <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-2">
              Your focus or specialty (optional)
            </span>
            <input
              type="text"
              maxLength={80}
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              placeholder={
                pendingInvite.role === 'manager'
                  ? 'e.g. Art Director / Lead Producer'
                  : 'e.g. Hard Surface, Vehicles, Props'
              }
              className="w-full px-3.5 py-2.5 bg-[#F5F5F0] dark:bg-[#141412] border border-[#E5E5E5] dark:border-[#2D2D2A] focus:border-[#171717] dark:focus:border-[#F5C542] focus:outline-none text-sm text-[#171717] dark:text-[#F5F5F0]"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-2 px-4 py-2.5 border border-[#E5E5E5] dark:border-[#2D2D2A] text-xs font-ui text-neutral-700 dark:text-neutral-300 hover:border-[#171717] dark:hover:border-[#F5F5F0] hover:text-[#171717] dark:hover:text-[#F5F5F0] transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Switch account
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={async () => {
                setSubmitting(true);
                try {
                  await acceptInvitation(specialty);
                } finally {
                  setSubmitting(false);
                }
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#171717] dark:bg-[#F5C542] text-white dark:text-[#171717] text-xs font-ui font-semibold hover:bg-neutral-800 dark:hover:bg-[#eab82f] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-[#F5C542] dark:text-[#171717]" />
              {submitting ? 'Joining workspace...' : 'Accept & Enter Workspace'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (accessState === 'uninvited' || accessState === 'deactivated') {
    return (
      <div className="flex-1 bg-[#F5F5F0] dark:bg-[#111110] flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white dark:bg-[#1A1A18] border border-[#171717] dark:border-[#2D2D2A] p-8 md:p-10">
          <div className="flex items-center justify-between border-b border-[#E5E5E5] dark:border-[#2D2D2A] pb-4 mb-6">
            <span className="font-ui text-sm font-bold tracking-[0.14em] text-[#171717] dark:text-[#F5F5F0]">
              MODELBOARD
            </span>
            <Lock className="w-4 h-4 text-neutral-500 dark:text-neutral-400" />
          </div>

          <h1 className="font-hand text-4xl font-semibold text-[#171717] dark:text-[#F5F5F0] mb-3">
            {accessState === 'deactivated' ? 'Workspace access paused' : 'Invitation required'}
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed mb-4">
            {accessState === 'deactivated'
              ? 'Your team membership is currently inactive. Contact the workspace Owner to restore access.'
              : 'MODELBOARD is an invite-only 3D production workspace. Your Google account does not have an active invitation yet.'}
          </p>

          <div className="bg-[#F5F5F0] dark:bg-[#141412] border border-[#E5E5E5] dark:border-[#2D2D2A] px-4 py-3 mb-6">
            <div className="font-ui text-[11px] text-neutral-500 dark:text-neutral-400 mb-0.5">
              Signed in as
            </div>
            <div className="text-sm font-medium text-[#171717] dark:text-[#F5F5F0] break-all">
              {firebaseUser?.email}
            </div>
          </div>

          <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed mb-6">
            Ask your Owner or Manager to add this exact email address in the Team panel, then sign
            back in.
          </p>

          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#171717] dark:bg-[#F5F5F0] text-white dark:text-[#171717] text-xs font-ui font-medium hover:bg-neutral-800 dark:hover:bg-white transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </div>
    );
  }

  // Signed-out Game Dev & 3D Modeler Studio Hero
  return (
    <div className="flex-1 bg-[#F5F5F0] text-[#171717] dark:bg-[#0E1012] dark:text-[#F5F5F0] flex flex-col">
      <header className="w-full border-b border-[#E5E5E5] dark:border-[#24282D] bg-[#F5F5F0]/95 dark:bg-[#0E1012]/95 backdrop-blur-sm">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3.5">
            <img
              src={studioLogo}
              alt="Its A Game Studio"
              className="h-10 w-auto object-contain bg-[#141414] px-2 py-1 border border-[#2A2F35]"
            />
            <span className="font-ui text-sm font-bold tracking-[0.14em] whitespace-nowrap shrink-0">
              MODELBOARD
            </span>
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 border border-[#E5E5E5] dark:border-[#2A2F35] text-[10px] font-ui font-semibold tracking-wider uppercase text-neutral-600 dark:text-neutral-400">
              3D Asset Pipeline
            </span>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex items-center gap-2 px-3 py-1.5 border border-[#E5E5E5] dark:border-[#2A2F35] text-xs font-ui text-neutral-600 dark:text-neutral-300 hover:border-[#171717] dark:hover:border-[#F5C542] hover:text-[#171717] dark:hover:text-[#F5F5F0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-[#F5C542]" /> : <Moon className="w-3.5 h-3.5" />}
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center">
        <div className="w-full max-w-[1400px] mx-auto px-6 md:px-10 py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Left editorial sign-in column */}
          <div className="lg:col-span-5 flex flex-col justify-between bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] p-8 md:p-10">
            <div>
              <p className="font-hand text-2xl text-neutral-600 dark:text-[#F5C542] mb-2">
                Visual references meet clean production
              </p>
              <h1 className="font-ui text-3xl md:text-4xl font-semibold tracking-tight leading-[1.15] text-[#171717] dark:text-[#F5F5F0] mb-5">
                Organize 3D briefs, references, and model reviews in one shared board.
              </h1>
              <p className="text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed mb-8">
                Managers upload multi-angle reference sheets and technical specs. 3D Modelers claim
                available briefs, post WIP renders, and deliver approved assets in real time.
              </p>

              <div className="border-t border-[#E5E5E5] dark:border-[#2D2D2A] pt-6 mb-8 grid grid-cols-3 gap-4 font-ui text-xs">
                <div>
                  <div className="font-semibold text-[#171717] dark:text-[#F5F5F0]">01. Briefs</div>
                  <div className="text-neutral-500 dark:text-neutral-400 mt-0.5">Specs & refs</div>
                </div>
                <div>
                  <div className="font-semibold text-[#171717] dark:text-[#F5F5F0]">02. Claim</div>
                  <div className="text-neutral-500 dark:text-neutral-400 mt-0.5">1-artist lock</div>
                </div>
                <div>
                  <div className="font-semibold text-[#171717] dark:text-[#F5F5F0]">03. Review</div>
                  <div className="text-neutral-500 dark:text-neutral-400 mt-0.5">WIP & approval</div>
                </div>
              </div>
            </div>

            <div>
              {actionError && (
                <div className="mb-4 px-3.5 py-2.5 border border-[#171717] dark:border-[#F5C542] bg-[#F5C542]/20 text-xs text-[#171717] dark:text-[#F5F5F0]">
                  {actionError}
                </div>
              )}

              <button
                type="button"
                onClick={() => void loginWithGoogle()}
                className="w-full flex items-center justify-between px-5 py-3.5 bg-[#171717] dark:bg-[#F5C542] text-white dark:text-[#171717] text-sm font-ui font-semibold hover:bg-neutral-800 dark:hover:bg-[#eab82f] transition-colors cursor-pointer"
              >
                <span>Continue with Google</span>
                <ArrowRight className="w-4 h-4 text-[#F5C542] dark:text-[#171717]" />
              </button>

              <p className="mt-3 text-xs text-neutral-500 dark:text-neutral-400">
                Invite-only workspace. Sign in with your invited studio Google account.
              </p>
            </div>
          </div>

          {/* Right 3D Viewport-Style Asset Showcase */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            <div className="bg-[#181C20] border border-[#2A2F35] text-[#F5F5F0] flex flex-col overflow-hidden">
              {/* Viewport Toolbar */}
              <div className="px-4 py-2.5 border-b border-[#2A2F35] bg-[#121518] flex flex-wrap items-center justify-between gap-2 font-ui text-[11px]">
                <div className="flex items-center gap-2.5">
                  <span className="inline-block w-2 h-2 rounded-full bg-[#F5C542]" />
                  <span className="font-semibold tracking-wider text-neutral-200">
                    IGS VIEWPORT // {featuredAsset.code}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-neutral-400">
                  <span>{featuredAsset.lod}</span>
                  <span aria-hidden="true">·</span>
                  <span>{featuredAsset.textures}</span>
                </div>
              </div>

              {/* Active 16:9 Viewport Render */}
              <div className="aspect-[16/9] w-full overflow-hidden bg-[#1D2227]">
                <SafeImage
                  src={featuredAsset.src}
                  alt={featuredAsset.alt}
                  className="w-full h-full object-cover"
                  fallbackLabel={featuredAsset.title}
                />
              </div>

              {/* Viewport Telemetry Footer */}
              <div className="px-4 py-3 border-t border-[#2A2F35] bg-[#121518] flex flex-wrap items-center justify-between gap-2 font-ui text-xs">
                <span className="font-semibold text-[#F5F5F0]">{featuredAsset.title}</span>
                <div className="flex flex-wrap items-center gap-3 text-neutral-400 tabular-nums">
                  <span>{featuredAsset.tris}</span>
                  <span aria-hidden="true">·</span>
                  <span>{featuredAsset.verts}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#F5C542]">{featuredAsset.dimensions}</span>
                </div>
              </div>
            </div>

            {/* Dual Asset Selector Cards (Image1 & Image2) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {HERO_SHOWCASE.map((item) => {
                const selected = item.id === featuredAsset.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveShowcase(item.id)}
                    aria-pressed={selected}
                    className={`text-left border p-2.5 transition-colors cursor-pointer bg-white dark:bg-[#15181B] ${
                      selected
                        ? 'border-[#171717] dark:border-[#F5C542] ring-1 ring-[#171717] dark:ring-[#F5C542]'
                        : 'border-[#E5E5E5] dark:border-[#24282D] hover:border-neutral-400 dark:hover:border-neutral-500'
                    }`}
                  >
                    <div className="aspect-[16/9] w-full overflow-hidden bg-[#1D2227] mb-2.5">
                      <SafeImage
                        src={item.src}
                        alt={item.alt}
                        className="w-full h-full object-cover"
                        fallbackLabel={item.title}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 font-ui text-xs">
                      <span className="font-semibold text-[#171717] dark:text-[#F5F5F0] truncate">
                        {item.code}
                      </span>
                      <span className="text-neutral-500 dark:text-neutral-400 shrink-0 tabular-nums">
                        {item.tris}
                      </span>
                    </div>
                    <div className="mt-0.5 font-ui text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                      {item.textures} · {item.dimensions}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
