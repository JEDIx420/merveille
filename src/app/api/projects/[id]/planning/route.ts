import { NextRequest,NextResponse } from "next/server";
import {getCloudflareContext} from "@opennextjs/cloudflare";
import {getSessionPrincipal} from "@/server/auth/session";
import {publicError,errorStatus} from "@/server/http/errors";
import {getProjectPlanning,updateTaskPlanning} from "@/server/domain/tasks/planning";
export async function GET(request:NextRequest,{params}:{params:Promise<{id:string}>}) {const {env}=await getCloudflareContext({async:true});const auth=await getSessionPrincipal(request,env);if(!auth.principal)return NextResponse.json({error:"Sign in to continue."},{status:401});try{return NextResponse.json({ok:true,...await getProjectPlanning(env.DB,auth.principal,(await params).id)});}catch(e){return NextResponse.json({error:publicError(e)},{status:errorStatus(e)});}}
export async function POST(request:NextRequest,{params}:{params:Promise<{id:string}>}) {const {env}=await getCloudflareContext({async:true});const auth=await getSessionPrincipal(request,env);if(!auth.principal)return NextResponse.json({error:"Sign in to continue."},{status:401});try{return NextResponse.json({ok:true,...await updateTaskPlanning(env.DB,auth.principal,(await params).id,await request.json())});}catch(e:any){return NextResponse.json({error:publicError(e),code:e.code},{status:errorStatus(e)});}}
