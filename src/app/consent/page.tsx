import { redirect } from "next/navigation";

// 나이 확인·약관 동의는 회원가입(온보딩) 때만 받는다 — 예전 주소로 들어오면 그냥 [포룸]으로 보낸다.
export default function ConsentPage() {
  redirect("/main");
}
