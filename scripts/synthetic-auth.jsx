import React from "react";
export const useSearchParams=()=>new URLSearchParams(location.search);
export const useAuth=()=>{const [isSignedIn,set]=React.useState(false);window.finish=()=>set(true);return {isSignedIn,isLoaded:true}};
export const SignUp=()=> <button onClick={()=>window.finish()}>Synthetic signup</button>;
