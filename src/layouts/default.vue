<template>
  <LayoutWrapper>
    <div id="float">
      <LayoutNavbar />
    </div>
    <LayoutMain>
      <slot />
    </LayoutMain>
  </LayoutWrapper>
</template>
<style lang="stylus" scoped>
#float
  @media screen and (max-width 950px)
    margin-top 70px

  & > *
    transform translateX(-100%)

    @media screen and (max-width 950px)
      transform translateX(-50%)
      bottom 0
</style>
