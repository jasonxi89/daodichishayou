module.exports = async () => {
  const { execSync } = await import('node:child_process')
  // Jest exports NODE_ENV=test. Taro then emits different WXML, WXSS and JS
  // from a standalone production build, including the styles we audit.
  execSync('npm run build:weapp', {
    stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'production' },
  })
}
