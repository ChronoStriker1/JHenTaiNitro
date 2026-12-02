import { Fragment, useCallback, useRef, useState, type ReactNode } from 'react'
import { useRoute } from 'nitro-ui-navigation'
import { Text, TextInput, useSafeAreaInsets, View, type TextInputRef } from 'nitro-ui-renderer'
import { AppScrollView, RemoteImage, TapBox, useTheme } from '../components/ui'
import { dismissKeyboard, openExternalUrl } from '../services/duo'
import {
  fetchGalleryDetail,
  postGalleryComment,
  voteGalleryComment,
  type GalleryComment,
  type GalleryDetail,
} from '../services/ehApi'
import { getCookieHeader, hasLoggedIn, useAppStore } from '../services/store'

function CommentsGroup({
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

export function GalleryCommentsScreen() {
  const { dark } = useTheme()
  const insets = useSafeAreaInsets()
  const store = useAppStore()
  const route = useRoute<any>()

  const initialDetail: GalleryDetail = route.params.detail
  const [detail, setDetail] = useState<GalleryDetail>(initialDetail)
  const [comments, setComments] = useState<GalleryComment[]>(initialDetail.comments ?? [])
  const [hasMore, setHasMore] = useState<boolean>(Boolean(initialDetail.hasMoreComments))
  const [loadedAll, setLoadedAll] = useState<boolean>(Boolean(store.settings.showAllComments))
  const [loading, setLoading] = useState<boolean>(false)
  const [posting, setPosting] = useState<boolean>(false)
  const [newComment, setNewComment] = useState<string>('')
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const commentInputRef = useRef<TextInputRef | null>(null)

  const loggedIn = hasLoggedIn(store.settings)
  const canVote = Boolean(loggedIn && detail.apiUid && detail.apiKey)

  const bg = dark ? '#000000' : '#f2f2f7'
  const card = dark ? '#1c1c1e' : '#ffffff'
  const text = dark ? '#ffffff' : '#000000'
  const sec = dark ? '#8e8e93' : '#6d6d72'
  const blue = dark ? '#0a84ff' : '#007aff'
  const green = dark ? '#30d158' : '#34c759'
  const red = dark ? '#ff453a' : '#ff3b30'
  const pillBg = dark ? '#2c2c2e' : '#e5e5ea'

  const reloadComments = useCallback(
    async (showAll: boolean) => {
      setLoading(true)
      setError(null)
      try {
        const fresh = await fetchGalleryDetail({
          gid: initialDetail.gid,
          token: initialDetail.token,
          thumbPage: 0,
          showAllComments: showAll,
          useEx: store.settings.useExHentai,
          redirectToEhOnFallback: store.settings.redirectToEhOnFallback,
          cookieHeader: getCookieHeader(),
        })
        setDetail(fresh)
        setComments(fresh.comments)
        setHasMore(Boolean(fresh.hasMoreComments) && !showAll)
        if (showAll) setLoadedAll(true)
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        setLoading(false)
      }
    },
    [
      initialDetail.gid,
      initialDetail.token,
      store.settings.useExHentai,
      store.settings.redirectToEhOnFallback,
    ],
  )

  const handlePostComment = async () => {
    if (posting) return
    dismissKeyboard()
    setPosting(true)
    setError(null)
    setStatusMsg(null)
    try {
      const msg = await postGalleryComment({
        galleryUrl: detail.url,
        text: newComment,
        cookieHeader: getCookieHeader(),
      })
      setNewComment('')
      commentInputRef.current?.setText('')
      setStatusMsg(msg)
      await reloadComments(loadedAll)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setPosting(false)
    }
  }

  const handleVote = async (commentId: string, vote: 1 | -1) => {
    if (!detail.apiUid || !detail.apiKey) return
    setError(null)
    try {
      const res = await voteGalleryComment({
        gid: detail.gid,
        token: detail.token,
        apiUid: detail.apiUid,
        apiKey: detail.apiKey,
        commentId,
        vote,
        useEx: store.settings.useExHentai,
        cookieHeader: getCookieHeader(),
      })
      if (typeof res.score === 'number') {
        const scoreStr = res.score > 0 ? `+${res.score}` : String(res.score)
        setComments((prev) => prev.map((c) => (c.id === commentId ? { ...c, score: scoreStr } : c)))
      }
      setStatusMsg(vote > 0 ? 'Upvoted comment.' : 'Downvoted comment.')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const scoreColor = (c: GalleryComment) => {
    if (c.isUploader) return blue
    const trimmed = c.score.trim()
    if (trimmed.startsWith('+')) return green
    if (trimmed.startsWith('-')) return red
    return sec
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
            {/* Gallery header summary */}
            <View
              layout={{ padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center' }}
              style={{ background: card, cornerRadius: 14 }}
            >
              <RemoteImage
                url={detail.coverUrl}
                layout={{ width: 46, height: 64 }}
                style={{ cornerRadius: 8 }}
                resizeMode="cover"
              />
              <View layout={{ flex: 1, gap: 3 }}>
                <Text fontSize={15} fontWeight="semibold" color={text} numberOfLines={2}>
                  {detail.title}
                </Text>
                <Text fontSize={12.5} color={sec}>
                  {`${comments.length} comment${comments.length === 1 ? '' : 's'}${hasMore && !loadedAll ? ' (more available)' : ''}`}
                </Text>
              </View>
            </View>

            {statusMsg ? (
              <CommentsGroup
                rows={[
                  <View layout={{ padding: 14 }}>
                    <Text fontSize={13.5} color={green}>
                      {statusMsg}
                    </Text>
                  </View>,
                ]}
              />
            ) : null}

            {error ? (
              <CommentsGroup
                header="Error"
                rows={[
                  <View layout={{ padding: 14 }}>
                    <Text fontSize={13.5} color={red}>
                      {error}
                    </Text>
                  </View>,
                ]}
              />
            ) : null}

            {/* Post New Comment */}
            {loggedIn ? (
              <CommentsGroup
                header="Post Comment"
                footer="E-Hentai requires comments to be at least 10 characters long."
                rows={[
                  <View layout={{ padding: 14, gap: 10 }}>
                    <View
                      layout={{ minHeight: 56, paddingHorizontal: 10, paddingVertical: 6 }}
                      style={{ background: pillBg, cornerRadius: 10 }}
                    >
                      <TextInput
                        ref={commentInputRef as any}
                        defaultValue={newComment}
                        placeholder="Write a comment..."
                        onTextChanged={(c) => setNewComment(c.text)}
                        layout={{ flex: 1, height: 44 }}
                      />
                    </View>
                    <TapBox
                      onTap={handlePostComment}
                      layout={{ minHeight: 38, alignItems: 'center', justifyContent: 'center' }}
                      style={{ cornerRadius: 10, background: blue }}
                    >
                      <Text fontSize={14.5} fontWeight="semibold" color="#ffffff">
                        {posting ? 'Posting...' : 'Post Comment'}
                      </Text>
                    </TapBox>
                  </View>,
                ]}
              />
            ) : null}

            {/* Comments list */}
            {comments.length === 0 ? (
              <CommentsGroup
                header="Comments"
                rows={[
                  <View layout={{ paddingVertical: 28, paddingHorizontal: 16, alignItems: 'center', gap: 6 }}>
                    <Text fontSize={15} fontWeight="medium" color={text}>
                      {loading ? 'Loading comments...' : 'No comments yet'}
                    </Text>
                    <Text fontSize={13} color={sec}>
                      Be the first to comment on E-Hentai.
                    </Text>
                  </View>,
                ]}
              />
            ) : (
              <CommentsGroup
                header={`Comments (${comments.length})`}
                rows={comments.map((c) => (
                  <View key={c.id} layout={{ paddingHorizontal: 16, paddingVertical: 13, gap: 6 }}>
                    <View
                      layout={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <View layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text
                          fontSize={14}
                          fontWeight="semibold"
                          color={c.isUploader ? blue : text}
                          numberOfLines={1}
                        >
                          {c.author}
                        </Text>
                        {c.isUploader ? (
                          <View
                            layout={{ paddingHorizontal: 6, paddingVertical: 2 }}
                            style={{ cornerRadius: 6, background: blue }}
                          >
                            <Text fontSize={10.5} fontWeight="bold" color="#ffffff">
                              Uploader
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      {!c.isUploader ? (
                        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          {canVote && /^\d+$/.test(c.id) ? (
                            <>
                              <TapBox
                                onTap={() => handleVote(c.id, 1)}
                                layout={{ paddingHorizontal: 7, paddingVertical: 2 }}
                                style={{ cornerRadius: 6, background: pillBg }}
                              >
                                <Text fontSize={11.5} fontWeight="bold" color={green}>
                                  +
                                </Text>
                              </TapBox>
                              <TapBox
                                onTap={() => handleVote(c.id, -1)}
                                layout={{ paddingHorizontal: 7, paddingVertical: 2 }}
                                style={{ cornerRadius: 6, background: pillBg }}
                              >
                                <Text fontSize={11.5} fontWeight="bold" color={red}>
                                  −
                                </Text>
                              </TapBox>
                            </>
                          ) : null}
                          <View
                            layout={{ paddingHorizontal: 7, paddingVertical: 2 }}
                            style={{ cornerRadius: 6, background: pillBg }}
                          >
                            <Text fontSize={11.5} fontWeight="semibold" color={scoreColor(c)}>
                              {c.score}
                            </Text>
                          </View>
                        </View>
                      ) : null}
                    </View>
                    {c.time ? (
                      <Text fontSize={11.5} color={sec}>
                        {c.time}
                      </Text>
                    ) : null}
                    <Text fontSize={14} lineHeight={20} color={text}>
                      {c.text}
                    </Text>
                  </View>
                ))}
              />
            )}

            {/* Actions */}
            <CommentsGroup
              header="Actions"
              rows={[
                !loadedAll ? (
                  <TapBox
                    onTap={() => {
                      if (!loading) reloadComments(true)
                    }}
                    layout={{ minHeight: 44, paddingHorizontal: 16, justifyContent: 'center' }}
                  >
                    <Text fontSize={15} fontWeight="medium" color={blue}>
                      {loading ? 'Loading All Comments...' : 'Load All Comments'}
                    </Text>
                  </TapBox>
                ) : null,
                <TapBox
                  onTap={() => {
                    if (!loading) reloadComments(loadedAll)
                  }}
                  layout={{ minHeight: 44, paddingHorizontal: 16, justifyContent: 'center' }}
                >
                  <Text fontSize={15} color={blue}>
                    {loading ? 'Refreshing...' : 'Refresh Comments'}
                  </Text>
                </TapBox>,
                <TapBox
                  onTap={() => openExternalUrl(`${detail.url}#comments`)}
                  layout={{ minHeight: 44, paddingHorizontal: 16, justifyContent: 'center' }}
                >
                  <Text fontSize={15} color={blue}>
                    Open Comments in Safari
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
