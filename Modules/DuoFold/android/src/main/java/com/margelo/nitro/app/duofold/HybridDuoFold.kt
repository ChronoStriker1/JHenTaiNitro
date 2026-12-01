package com.margelo.nitro.app.duofold

class HybridDuoFold : HybridDuoFoldSpec() {
  private val memoryStore = mutableMapOf<String, String>()

  override fun getMetrics(): ScreenMetrics =
    ScreenMetrics(width = 412.0, height = 915.0, scale = 3.0, hasVerticalBar = false, folds = emptyArray())

  override fun startObserving(onChange: (metrics: ScreenMetrics) -> Unit) {
    onChange(getMetrics())
  }

  override fun stopObserving() {}

  override fun getStorage(key: String): String? = memoryStore[key]

  override fun setStorage(key: String, value: String) {
    memoryStore[key] = value
  }

  override fun removeStorage(key: String) {
    memoryStore.remove(key)
  }

  companion object : HybridDuoFoldSpec.Companion {
    override fun constructor() = HybridDuoFold()
  }
}
