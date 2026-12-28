#include <algorithm>
#include <array>
#include <cmath>
#include <tuple>
#include <vector>
#include <unordered_map>
#include <cstdint>
using Box = std::array<int,4>;
using Option = std::tuple<double,double,int,int>;
struct Result {double score; int axis, cut;};
struct Search {
 const float* maps[2]; int width[2]; double scale,threshold,penalty,regularize,aspect; int radius,minimum,beam;
 std::unordered_map<uint64_t,Result> memo;
 static uint64_t id(Box b){
  return (uint64_t(b[0])<<48)|(uint64_t(b[1])<<32)|(uint64_t(b[2])<<16)|b[3];
 }
 double visit(Box b){
  auto key=id(b);auto found=memo.find(key); if(found!=memo.end())return found->second.score;
  if(memo.size()>=40000)throw 1;
  double w=(b[2]-b[0])/scale,h=(b[3]-b[1])/scale;
  Result best{-regularize*(std::abs(w*h-1)+aspect*std::abs(w-h)),-1,0};
  std::vector<Option> options;
  for(int axis=0;axis<2;axis++){
   int start=b[axis]+minimum,end=b[axis+2]-minimum;
   if(end<start)continue;
   int lo=b[1-axis], hi=b[3-axis], span=hi-lo;
   const float *a=maps[axis]+width[axis]*(hi-5), *c=maps[axis]+width[axis]*(lo+5);
   std::vector<float> line(end-start+1);
   for(int i=start;i<=end;i++)line[i-start]=(a[i]-c[i])/float(span-10);
   double factor=std::pow(span/scale,.85);
   auto peak=[&](int i){
    auto j=line.begin()+(i-start);
    return *j==*std::max_element(j-std::min(radius,i-start),j+std::min(radius,end-i)+1);
   };
   for(int i=start;i<=end;i++){
    if(!peak(i))continue;
    int first=i;while(i<end && peak(i+1))++i;
    int pos=(first+i)/2;
    double gain=(line[pos-start]-threshold)*factor-penalty;
    double dist=std::abs(double(pos-b[axis])/(b[axis+2]-b[axis])-.5);
    options.emplace_back(gain-.2*dist,gain,axis,pos);
   }
  }
  std::sort(options.rbegin(),options.rend());
  if(int(options.size())>beam && beam>=2){
   auto k=std::find_if(options.begin(),options.end(),[&](const auto& o){return std::get<2>(o)!=std::get<2>(options[0]);});
   if(k!=options.end() && k-options.begin()>=beam)std::rotate(options.begin()+1,k,k+1);
  }
  for(int i=0;i<std::min(beam,int(options.size()));i++){
   auto [priority,gain,d,p]=options[i];Box l=b,r=b;l[d+2]=p;r[d]=p;
   double score=gain+visit(l)+visit(r);
   if(score>best.score)best={score,d,p};
  }
  memo.emplace(key,best);return best.score;
 }
 int write(Box b,int* dest,int len){
  Result choice=memo.at(id(b));int d=choice.axis;
  if(d<0){if(len<1)throw 2;std::copy_n(b.begin(),4,dest);return 1;}
  Box l=b,r=b;l[d+2]=choice.cut;r[d]=choice.cut;
  int n=write(l,dest,len);return n+write(r,dest+4*n,len-n);
 }
};
extern "C" int solve22(const float *x,const float*y,int w,int h,double sc,double th,double cost,double reg,double asp,int rad,int minsize,int beam,int*out,int len){
 if(!x||!y||!out||w<16||h<16||w>2048||h>2048||beam>8||beam<1||sc<=0||minsize<16||rad<0)return -1;
 try {Search s{{x,y},{w,h},sc,th,cost,reg,asp,rad,minsize,beam,{}};Box b{0,0,w,h};s.visit(b);return s.write(b,out,len);}
 catch(...){return -1;}
}
