import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigation } from 'nitro-ui-navigation'
import { Text, TextInput, useSafeAreaInsets, View, type TextInputRef } from 'nitro-ui-renderer'
import { AppScrollView, TapBox, useTheme } from '../components/ui'
import { dismissKeyboard } from '../services/duo'
import {
  DEFAULT_SEARCH_FILTERS,
  getCategoryColor,
  type SearchFilters,
} from '../services/ehApi'
import { resetFilters, updateFilters, useAppStore } from '../services/store'

const CATEGORY_TOGGLES: { key: keyof SearchFilters; label: string; category: string }[] = [
  { key: 'includeDoujinshi', label: 'Doujinshi', category: 'Doujinshi' },
  { key: 'includeManga', label: 'Manga', category: 'Manga' },
  { key: 'includeArtistCG', label: 'Artist CG', category: 'Artist CG' },
  { key: 'includeGameCG', label: 'Game CG', category: 'Game CG' },
  { key: 'includeWestern', label: 'Western', category: 'Western' },
  { key: 'includeNonH', label: 'Non-H', category: 'Non-H' },
  { key: 'includeImageSet', label: 'Image Set', category: 'Image Set' },
  { key: 'includeCosplay', label: 'Cosplay', category: 'Cosplay' },
  { key: 'includeAsianPorn', label: 'Asian Porn', category: 'Asian Porn' },
  { key: 'includeMisc', label: 'Misc', category: 'Misc' },
]

const LANGUAGES: { value: string; label: string }[] = [
  { value: 'english', label: 'English' },
  { value: 'japanese', label: 'Japanese' },
  { value: 'chinese', label: 'Chinese' },
  { value: 'korean', label: 'Korean' },
  { value: 'spanish', label: 'Spanish' },
  { value: 'french', label: 'French' },
  { value: 'russian', label: 'Russian' },
]

const RATINGS: { value: number; label: string }[] = [
  { value: 1, label: 'Any' },
  { value: 2, label: '2★+' },
  { value: 3, label: '3★+' },
  { value: 4, label: '4★+' },
  { value: 5, label: '5★' },
]

function FilterGroup({
  header,
  footer,
  rows,
}: {
  header?: string
  footer?: string
  rows: Array<ReactNode | null | undefined | false>
}) {
  const { dark } = useTheme()
  const card = dark ? '#1c1c1e' : '#ffffff'
  const sep = dark ? '#38383a' : '#e5e5ea'
  const sec = dark ? '#8e8e93' : '#6d6d72'
  const visible = rows.filter(Boolean) as ReactNode[]
  if (visible.length === 0) return null

  return (
    <View layout={{ gap: 6 }}>
      {header ? (
        <Text fontSize={12} color={sec} layout={{ marginLeft: 16, marginTop: 4 }}>
          {header.toUpperCase()}
        </Text>
      ) : null}
      <View layout={{ overflow: 'hidden' }} style={{ background: card, cornerRadius: 14 }}>
        {visible.map((row, idx) => (
          <Fragment key={idx}>
            {idx > 0 ? (
              <View layout={{ height: 1, marginLeft: 16 }} style={{ background: sep }} />
            ) : null}
            {row}
          </Fragment>
        ))}
      </View>
      {footer ? (
        <Text fontSize={12} lineHeight={16} color={sec} layout={{ marginHorizontal: 16 }}>
          {footer}
        </Text>
      ) : null}
    </View>
  )
}

function FilterSwitch({ value, onToggle }: { value: boolean; onToggle: () => void }) {
  const { dark } = useTheme()
  const green = dark ? '#30d158' : '#34c759'
  const off = dark ? '#39393d' : '#e9e9eb'
  return (
    <TapBox
      onTap={onToggle}
      layout={{
        width: 51,
        height: 31,
        padding: 2,
        justifyContent: 'center',
        alignItems: value ? 'flex-end' : 'flex-start',
      }}
      style={{ cornerRadius: 16, background: value ? green : off }}
    >
      <View layout={{ width: 27, height: 27 }} style={{ cornerRadius: 14, background: '#ffffff' }} />
    </TapBox>
  )
}

export function FiltersScreen() {
  const { dark } = useTheme()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<any>()
  const store = useAppStore()

  const bg = dark ? '#000000' : '#f2f2f7'
  const text = dark ? '#ffffff' : '#000000'
  const sec = dark ? '#8e8e93' : '#6d6d72'
  const blue = dark ? '#0a84ff' : '#007aff'
  const red = dark ? '#ff453a' : '#ff3b30'
  const chipOff = dark ? '#2c2c2e' : '#e5e5ea'
  const segBg = dark ? '#2c2c2e' : '#e5e5ea'
  const segActive = dark ? '#636366' : '#ffffff'

  const [draft, setDraft] = useState<SearchFilters>({
    ...store.filters,
    languages: [...store.filters.languages],
  })
  const draftRef = useRef<SearchFilters>(draft)
  draftRef.current = draft
  const initialSigRef = useRef<string>(JSON.stringify(store.filters))
  const committedRef = useRef<boolean>(false)

  useEffect(() => {
    return () => {
      if (!committedRef.current && JSON.stringify(draftRef.current) !== initialSigRef.current) {
        updateFilters(draftRef.current)
      }
    }
  }, [])

  const minPageRef = useRef<TextInputRef | null>(null)
  const maxPageRef = useRef<TextInputRef | null>(null)

  const setAllCategories = (enabled: boolean) => {
    setDraft((prev) => ({
      ...prev,
      includeDoujinshi: enabled,
      includeManga: enabled,
      includeArtistCG: enabled,
      includeGameCG: enabled,
      includeWestern: enabled,
      includeNonH: enabled,
      includeImageSet: enabled,
      includeCosplay: enabled,
      includeAsianPorn: enabled,
      includeMisc: enabled,
    }))
  }

  const toggleLanguage = (lang: string) => {
    setDraft((prev) => {
      const exists = prev.languages.includes(lang)
      return {
        ...prev,
        languages: exists
          ? prev.languages.filter((l) => l !== lang)
          : [...prev.languages, lang],
      }
    })
  }

  const clearLanguages = () => {
    setDraft((prev) => ({ ...prev, languages: [] }))
  }

  const handleApply = () => {
    dismissKeyboard()
    committedRef.current = true
    updateFilters(draftRef.current)
    navigation.goBack()
  }

  const handleReset = () => {
    dismissKeyboard()
    const fresh: SearchFilters = { ...DEFAULT_SEARCH_FILTERS, languages: [] }
    draftRef.current = fresh
    initialSigRef.current = JSON.stringify(fresh)
    setDraft(fresh)
    minPageRef.current?.setText('')
    maxPageRef.current?.setText('')
    resetFilters()
  }

  return (
    <View
      layout={{
        flex: 1,
        paddingTop: insets.top,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
      style={{ background: bg }}
    >
      <AppScrollView contentInsetAdjustmentBehavior="never" layout={{ flex: 1 }}>
        <View layout={{ padding: 16, paddingBottom: insets.bottom + 36, alignItems: 'center' }}>
          <View layout={{ width: '100%', maxWidth: 680, gap: 20 }}>
            {/* 1. Categories */}
            <FilterGroup
              header="Categories"
              footer="Disabled categories are excluded via E-Hentai's f_cats filter."
              rows={[
                <View layout={{ padding: 14, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {CATEGORY_TOGGLES.map((cat) => {
                    const enabled = Boolean(draft[cat.key])
                    const color = getCategoryColor(cat.category)
                    return (
                      <TapBox
                        key={cat.key}
                        onTap={() =>
                          setDraft((prev) => ({
                            ...prev,
                            [cat.key]: !prev[cat.key],
                          }))
                        }
                        layout={{ paddingHorizontal: 12, paddingVertical: 8 }}
                        style={{
                          cornerRadius: 10,
                          background: enabled ? color : chipOff,
                        }}
                      >
                        <Text
                          fontSize={13}
                          fontWeight="semibold"
                          color={enabled ? '#ffffff' : sec}
                        >
                          {cat.label}
                        </Text>
                      </TapBox>
                    )
                  })}
                </View>,
                <View layout={{ flexDirection: 'row' }}>
                  <TapBox
                    onTap={() => setAllCategories(true)}
                    layout={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Text fontSize={14.5} color={blue}>
                      Select All Categories
                    </Text>
                  </TapBox>
                  <View layout={{ width: 1 }} style={{ background: dark ? '#38383a' : '#e5e5ea' }} />
                  <TapBox
                    onTap={() => setAllCategories(false)}
                    layout={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Text fontSize={14.5} color={sec}>
                      Clear All
                    </Text>
                  </TapBox>
                </View>,
              ]}
            />

            {/* 2. Languages (Multi-Select + Any to clear) */}
            <FilterGroup
              header={`Languages${draft.languages.length > 0 ? ` (${draft.languages.length} Selected)` : ''}`}
              footer="Select one or more languages to match any of them. Tap Any to clear all language selections."
              rows={[
                <TapBox
                  onTap={clearLanguages}
                  layout={{
                    minHeight: 44,
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <Text
                    fontSize={15}
                    fontWeight={draft.languages.length === 0 ? 'semibold' : 'regular'}
                    color={draft.languages.length === 0 ? text : blue}
                  >
                    {draft.languages.length === 0 ? 'Any Language' : 'Any (Clear Selection)'}
                  </Text>
                  {draft.languages.length === 0 ? (
                    <Text fontSize={16} fontWeight="bold" color={blue}>
                      ✓
                    </Text>
                  ) : null}
                </TapBox>,
                ...LANGUAGES.map((lang) => {
                  const selected = draft.languages.includes(lang.value)
                  return (
                    <TapBox
                      key={lang.value}
                      onTap={() => toggleLanguage(lang.value)}
                      layout={{
                        minHeight: 44,
                        paddingHorizontal: 16,
                        paddingVertical: 10,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <Text fontSize={15} color={text}>
                        {lang.label}
                      </Text>
                      {selected ? (
                        <Text fontSize={16} fontWeight="bold" color={blue}>
                          ✓
                        </Text>
                      ) : null}
                    </TapBox>
                  )
                }),
              ]}
            />

            {/* 3. Minimum Rating */}
            <FilterGroup
              header="Minimum Rating"
              rows={[
                <View layout={{ paddingHorizontal: 14, paddingVertical: 10 }}>
                  <View
                    layout={{ flexDirection: 'row', padding: 2, gap: 2 }}
                    style={{ background: segBg, cornerRadius: 9 }}
                  >
                    {RATINGS.map((r) => {
                      const active = draft.minimumRating === r.value
                      return (
                        <TapBox
                          key={r.value}
                          onTap={() => setDraft((prev) => ({ ...prev, minimumRating: r.value }))}
                          layout={{ flex: 1, paddingVertical: 7, alignItems: 'center' }}
                          style={{
                            cornerRadius: 7,
                            background: active ? segActive : 'transparent',
                          }}
                        >
                          <Text
                            fontSize={13}
                            fontWeight={active ? 'semibold' : 'regular'}
                            color={text}
                          >
                            {r.label}
                          </Text>
                        </TapBox>
                      )
                    })}
                  </View>
                </View>,
              ]}
            />

            {/* 4. Page Count Range */}
            <FilterGroup
              header="Page Count"
              footer="Leave blank for no lower or upper page limit."
              rows={[
                <View
                  layout={{
                    minHeight: 46,
                    paddingHorizontal: 16,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <Text fontSize={15} color={text}>
                    Minimum Pages
                  </Text>
                  <View
                    layout={{ width: 110, height: 34, paddingHorizontal: 10, justifyContent: 'center' }}
                    style={{ background: chipOff, cornerRadius: 8 }}
                  >
                    <TextInput
                      ref={minPageRef as any}
                      defaultValue={draft.pageAtLeast}
                      placeholder="Any"
                      onTextChanged={(c) =>
                        setDraft((prev) => ({ ...prev, pageAtLeast: c.text.replace(/[^0-9]/g, '') }))
                      }
                      layout={{ flex: 1, height: 32 }}
                    />
                  </View>
                </View>,
                <View
                  layout={{
                    minHeight: 46,
                    paddingHorizontal: 16,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <Text fontSize={15} color={text}>
                    Maximum Pages
                  </Text>
                  <View
                    layout={{ width: 110, height: 34, paddingHorizontal: 10, justifyContent: 'center' }}
                    style={{ background: chipOff, cornerRadius: 8 }}
                  >
                    <TextInput
                      ref={maxPageRef as any}
                      defaultValue={draft.pageAtMost}
                      placeholder="Any"
                      onTextChanged={(c) =>
                        setDraft((prev) => ({ ...prev, pageAtMost: c.text.replace(/[^0-9]/g, '') }))
                      }
                      layout={{ flex: 1, height: 32 }}
                    />
                  </View>
                </View>,
              ]}
            />

            {/* 5. Advanced Options */}
            <FilterGroup
              header="Advanced Options"
              rows={(
                [
                  { key: 'onlySearchExpunged', label: 'Show Expunged Galleries' },
                  { key: 'onlyWithTorrents', label: 'Only Galleries With Torrents' },
                  { key: 'disableLanguageFilter', label: 'Disable Account Language Filter' },
                  { key: 'disableUploaderFilter', label: 'Disable Account Uploader Filter' },
                  { key: 'disableTagFilter', label: 'Disable Account Tag Filter' },
                ] as { key: keyof SearchFilters; label: string }[]
              ).map((flag) => {
                const value = Boolean(draft[flag.key])
                const toggle = () => setDraft((prev) => ({ ...prev, [flag.key]: !prev[flag.key] }))
                return (
                  <TapBox
                    key={flag.key}
                    onTap={toggle}
                    layout={{
                      minHeight: 46,
                      paddingHorizontal: 16,
                      paddingVertical: 8,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <Text fontSize={15} color={text} layout={{ flex: 1 }}>
                      {flag.label}
                    </Text>
                    <FilterSwitch value={value} onToggle={toggle} />
                  </TapBox>
                )
              })}
            />

            {/* 6. Apply / Reset Actions */}
            <FilterGroup
              rows={[
                <TapBox
                  onTap={handleApply}
                  layout={{ minHeight: 46, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Text fontSize={16} fontWeight="semibold" color={blue}>
                    Apply Filters
                  </Text>
                </TapBox>,
                <TapBox
                  onTap={handleReset}
                  layout={{ minHeight: 46, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Text fontSize={15} color={red}>
                    Reset All Filters
                  </Text>
                </TapBox>,
              ]}
            />
          </View>
        </View>
      </AppScrollView>
    </View>
  )
}
