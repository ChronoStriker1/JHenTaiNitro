import { useMemo, type ReactNode } from 'react'
import { isLiquidGlassSupported, LiquidGlassView } from 'nitro-ui-glass'
import {
  Image,
  ScrollView,
  ScrollViewContent,
  TapGestureRecognizer,
  Text,
  useColorScheme,
  View,
  type ColorValue,
  type ContentInsetAdjustmentBehavior,
  type SharedStyleProps,
  type SharedViewProps,
} from 'nitro-ui-renderer'

type LayoutStyleProps = NonNullable<SharedViewProps['layout']>

export function AppScrollView({
  children,
  layout,
  contentInsetAdjustmentBehavior = 'automatic',
}: {
  children?: ReactNode
  layout?: LayoutStyleProps
  contentInsetAdjustmentBehavior?: ContentInsetAdjustmentBehavior
}) {
  return (
    <ScrollView contentInsetAdjustmentBehavior={contentInsetAdjustmentBehavior} layout={{ flex: 1, ...layout }}>
      <ScrollViewContent>{children}</ScrollViewContent>
    </ScrollView>
  )
}
import { getCategoryColor, type GalleryPageThumb, type GallerySummary } from '../services/ehApi'
import { getRemoteImageLoader, getThumbImageLoader } from '../services/imageCache'
import { useAppStore } from '../services/store'

export interface ThemeColors {
  dark: boolean
  bg: string
  surface: string
  surfaceAlt: string
  border: string
  text: string
  textMuted: string
  accent: string
  accentFg: string
  glassFallback: string
}

export function useTheme(): ThemeColors {
  const systemDark = useColorScheme() === 'dark'
  const { settings } = useAppStore()
  const dark =
    settings.themeMode === 'dark'
      ? true
      : settings.themeMode === 'light'
        ? false
        : systemDark
  return useMemo(
    () =>
      dark
        ? {
            dark: true,
            bg: '#0c0e12',
            surface: '#161921',
            surfaceAlt: '#1e222d',
            border: '#2a2f3d',
            text: '#f2f4f8',
            textMuted: '#98a1b2',
            accent: '#7aa7ff',
            accentFg: '#0a1222',
            glassFallback: 'rgba(22, 26, 36, 0.88)',
          }
        : {
            dark: false,
            bg: '#f5f6f9',
            surface: '#ffffff',
            surfaceAlt: '#ebedf2',
            border: '#d8dde8',
            text: '#111318',
            textMuted: '#5f6778',
            accent: '#2b66e0',
            accentFg: '#ffffff',
            glassFallback: 'rgba(255, 255, 255, 0.88)',
          },
    [dark],
  )
}

export function TapBox({
  onTap,
  layout,
  style,
  children,
}: {
  onTap?: () => void
  layout?: LayoutStyleProps
  style?: SharedStyleProps
  children?: ReactNode
}) {
  const gestures = useMemo(() => {
    if (!onTap) return undefined
    const g = new TapGestureRecognizer()
    g.onTap = onTap
    return [g]
  }, [onTap])

  return (
    <View layout={layout} style={style} gestureRecognizers={gestures}>
      {children}
    </View>
  )
}

export function GlassButton({
  label,
  active,
  onTap,
  layout,
  darkForce,
}: {
  label: string
  active?: boolean
  onTap: () => void
  layout?: LayoutStyleProps
  darkForce?: boolean
}) {
  const theme = useTheme()
  const gestures = useMemo(() => {
    const g = new TapGestureRecognizer()
    g.onTap = onTap
    return [g]
  }, [onTap])

  const bg: ColorValue | undefined = active
    ? theme.accent
    : isLiquidGlassSupported
      ? undefined
      : darkForce
        ? 'rgba(20, 22, 28, 0.88)'
        : theme.glassFallback

  const textColor: ColorValue = active ? theme.accentFg : darkForce ? '#f2f4f8' : theme.text

  return (
    <LiquidGlassView
      interactive
      gestureRecognizers={gestures}
      style={{
        cornerRadius: 18,
        background: bg,
      }}
      layout={{
        paddingHorizontal: 14,
        paddingVertical: 8,
        alignItems: 'center',
        justifyContent: 'center',
        ...layout,
      }}
    >
      <Text fontSize={13} fontWeight="semibold" color={textColor} numberOfLines={1}>
        {label}
      </Text>
    </LiquidGlassView>
  )
}

export function RemoteImage({
  url,
  layout,
  style,
  resizeMode = 'cover',
  decodeSize,
}: {
  url?: string
  layout?: LayoutStyleProps
  style?: SharedStyleProps
  resizeMode?: 'cover' | 'contain' | 'stretch' | 'center'
  decodeSize?: 'view' | 'original'
}) {
  const theme = useTheme()
  const loader = useMemo(() => (url ? getRemoteImageLoader(url) : undefined), [url])

  if (!loader) {
    return (
      <View
        layout={{ alignItems: 'center', justifyContent: 'center', ...layout }}
        style={{ background: theme.surfaceAlt, ...style }}
      >
        <Text fontSize={12} color={theme.textMuted}>
          No Image
        </Text>
      </View>
    )
  }

  return (
    <Image
      image={loader}
      recyclingKey={url}
      resizeMode={resizeMode}
      decodeSize={decodeSize}
      layout={{ overflow: 'hidden', ...layout }}
      style={{ background: theme.surfaceAlt, ...style }}
    />
  )
}

export function ThumbImage({
  thumb,
  layout,
  style,
  resizeMode = 'cover',
}: {
  thumb: GalleryPageThumb
  layout?: LayoutStyleProps
  style?: SharedStyleProps
  resizeMode?: 'cover' | 'contain' | 'stretch' | 'center'
}) {
  const theme = useTheme()
  const loader = useMemo(() => getThumbImageLoader(thumb), [thumb])
  if (!loader) {
    return <View layout={layout} style={{ background: theme.surfaceAlt, ...style }} />
  }
  return (
    <Image
      image={loader}
      recyclingKey={`${thumb.thumbUrl}#${thumb.index}`}
      resizeMode={resizeMode}
      layout={layout}
      style={{ background: theme.surfaceAlt, ...style }}
    />
  )
}

export function GalleryCoverCard({
  gallery,
  width,
  progressPage,
  watchedColor,
  isOffline,
  onPress,
}: {
  gallery: GallerySummary
  width: number
  progressPage?: number
  watchedColor?: string
  isOffline?: boolean
  onPress: () => void
}) {
  const theme = useTheme()
  const coverHeight = Math.round(width * 1.38)
  const catColor = getCategoryColor(gallery.category)
  const progressRatio =
    progressPage && gallery.pageCount > 0 ? Math.min(1, (progressPage + 1) / gallery.pageCount) : 0

  return (
    <TapBox onTap={onPress} layout={{ width, flexDirection: 'column', gap: 6 }}>
      <View
        layout={{ width, height: coverHeight, overflow: 'hidden', position: 'relative' }}
        style={{ cornerRadius: 12, background: theme.surfaceAlt }}
      >
        <RemoteImage
          url={gallery.coverUrl}
          layout={{ width, height: coverHeight }}
          style={{ cornerRadius: 12 }}
          resizeMode="cover"
        />
        {/* Category pill top-left */}
        <View
          layout={{
            position: 'absolute',
            top: 6,
            left: 6,
            paddingHorizontal: 6,
            paddingVertical: 2,
          }}
          style={{ cornerRadius: 6, background: catColor }}
        >
          <Text fontSize={10} fontWeight="bold" color="#ffffff" numberOfLines={1}>
            {gallery.category}
          </Text>
        </View>
        {/* Watched tag / Offline badges top-right */}
        {watchedColor || isOffline ? (
          <View
            layout={{
              position: 'absolute',
              top: 6,
              right: 6,
              flexDirection: 'row',
              gap: 4,
              alignItems: 'center',
            }}
          >
            {isOffline ? (
              <View
                layout={{ paddingHorizontal: 5, paddingVertical: 2 }}
                style={{ cornerRadius: 5, background: 'rgba(10, 132, 255, 0.9)' }}
              >
                <Text fontSize={9.5} fontWeight="bold" color="#ffffff">
                  DL
                </Text>
              </View>
            ) : null}
            {watchedColor ? (
              <View
                layout={{ width: 10, height: 10, borderWidth: 1.5 }}
                style={{ cornerRadius: 5, background: watchedColor, borderColor: '#ffffff' }}
              />
            ) : null}
          </View>
        ) : null}
        {/* Page count & rating bottom-right */}
        <View
          layout={{
            position: 'absolute',
            bottom: 6,
            right: 6,
            paddingHorizontal: 6,
            paddingVertical: 2,
          }}
          style={{ cornerRadius: 6, background: 'rgba(10, 12, 16, 0.74)' }}
        >
          <Text fontSize={10} fontWeight="semibold" color="#ffffff" numberOfLines={1}>
            {gallery.pageCount > 0 ? `${gallery.pageCount}P` : ''}
            {gallery.rating > 0 ? `${gallery.pageCount > 0 ? ' · ' : ''}★${gallery.rating.toFixed(1)}` : ''}
          </Text>
        </View>
        {progressRatio > 0 ? (
          <View
            layout={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3 }}
            style={{ background: 'rgba(0,0,0,0.5)' }}
          >
            <View
              layout={{ width: Math.max(8, Math.round(width * progressRatio)), height: 3 }}
              style={{ background: theme.accent }}
            />
          </View>
        ) : null}
      </View>

      <View layout={{ paddingHorizontal: 2, gap: 2 }}>
        <Text fontSize={13} fontWeight="semibold" color={theme.text} numberOfLines={2} ellipsizeMode="tail">
          {gallery.title}
        </Text>
        <Text fontSize={11} color={theme.textMuted} numberOfLines={1} ellipsizeMode="tail">
          {gallery.uploader || gallery.language || gallery.publishTime}
          {progressPage && progressPage > 0 ? ` · P${progressPage + 1}` : ''}
        </Text>
      </View>
    </TapBox>
  )
}

export function GalleryListRow({
  gallery,
  compact,
  showTags,
  progressPage,
  onPress,
}: {
  gallery: GallerySummary
  compact?: boolean
  showTags?: boolean
  progressPage?: number
  onPress: () => void
}) {
  const theme = useTheme()
  const catColor = getCategoryColor(gallery.category)
  const coverW = compact ? 92 : 56
  const coverH = compact ? 128 : 78

  return (
    <TapBox
      onTap={onPress}
      layout={{
        flexDirection: 'row',
        gap: 12,
        padding: compact ? 10 : 8,
        alignItems: 'flex-start',
      }}
      style={{
        background: theme.surface,
        cornerRadius: 14,
        borderColor: theme.border,
      }}
    >
      <RemoteImage
        url={gallery.coverUrl}
        layout={{ width: coverW, height: coverH }}
        style={{ cornerRadius: 9 }}
        resizeMode="cover"
      />
      <View layout={{ flex: 1, gap: compact ? 6 : 4 }}>
        <Text
          fontSize={compact ? 14 : 13}
          fontWeight="semibold"
          color={theme.text}
          numberOfLines={2}
          ellipsizeMode="tail"
        >
          {gallery.title}
        </Text>
        <View layout={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
          <View
            layout={{ paddingHorizontal: 6, paddingVertical: 2 }}
            style={{ cornerRadius: 6, background: catColor }}
          >
            <Text fontSize={10.5} fontWeight="bold" color="#ffffff">
              {gallery.category}
            </Text>
          </View>
          {gallery.pageCount > 0 ? (
            <Text fontSize={11.5} color={theme.textMuted}>
              {`${gallery.pageCount}P`}
            </Text>
          ) : null}
          {gallery.rating > 0 ? (
            <Text fontSize={11.5} fontWeight="semibold" color={theme.accent}>
              {`★ ${gallery.rating.toFixed(1)}`}
            </Text>
          ) : null}
          {gallery.uploader ? (
            <Text fontSize={11.5} color={theme.textMuted} numberOfLines={1}>
              {gallery.uploader}
            </Text>
          ) : null}
          {progressPage && progressPage > 0 ? (
            <Text fontSize={11.5} fontWeight="semibold" color={theme.accent}>
              {`P${progressPage + 1}`}
            </Text>
          ) : null}
        </View>
        {compact && showTags && gallery.tags.length > 0 ? (
          <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
            {gallery.tags.slice(0, 6).map((t) => {
              const label = t.includes(':') ? t.split(':').slice(1).join(':') : t
              return (
                <View
                  key={t}
                  layout={{ paddingHorizontal: 6, paddingVertical: 2 }}
                  style={{ cornerRadius: 6, background: theme.surfaceAlt }}
                >
                  <Text fontSize={10.5} color={theme.textMuted} numberOfLines={1}>
                    {label}
                  </Text>
                </View>
              )
            })}
          </View>
        ) : null}
      </View>
    </TapBox>
  )
}
