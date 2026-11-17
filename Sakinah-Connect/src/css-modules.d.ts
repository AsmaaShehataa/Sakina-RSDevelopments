declare module "*.css" {
  const classes: { readonly [key: string]: string };
  export default classes;
}

declare module "@fontsource/*" {}
declare module "@fontsource-variable/*" {}