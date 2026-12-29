// Guangyu's fixed G'MIC effects. Distributed under CeCILL-C 1.0.
// No user input reaches the command interpreter. The module has no host file access.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include "gmic.h"
#include "filters.h"

using namespace gmic_library;

namespace {
float sat(float v) { return std::max(0.f, std::min(1.f, v)); }
unsigned char byte(float v) { return static_cast<unsigned char>(255 * sat(v/255) + .5f); }
float grain(unsigned x, unsigned y) {
  unsigned n = x*374761393u + y*668265263u;
  n = (n^(n>>13))*1274126177u;
  return ((n^(n>>16)) & 255)/255.f - .5f;
}
}

// Each tile includes a halo. x0, y0 are coordinates in the complete image,
// so grain and halftone dots stay aligned across tile boundaries.
extern "C" int creative(uint8_t* rgba, int w, int h, int kind, int x0, int y0, int edge) {
  if (!rgba || w<1 || h<1 || w>768 || h>768 || x0<0 || y0<0 ||
      x0>3200 || y0>3200 || edge<1 || edge>3200) return 1;
  const float s = std::max(.48f, edge/1080.f);
  const int n = w*h;
  char cmd[160];
  switch (kind) {
    case 1: std::snprintf(cmd,sizeof cmd,"blur %.4f unsharp %.4f,0.72,0 cut 0,255",1.65*s,3.6*s); break;
    case 2: std::snprintf(cmd,sizeof cmd,"luminance +blur %.4f",3.9*s); break;
    case 3: std::snprintf(cmd,sizeof cmd,"luminance blur %.4f",.82*s); break;
    case 4: std::snprintf(cmd,sizeof cmd,"blur %.4f +blur %.4f",.65*s,3.9*s); break;
    case 5: std::snprintf(cmd,sizeof cmd,"blur %.4f unsharp %.4f,0.48,0 cut 0,255",2.85*s,5.0*s); break;
    case 6: std::snprintf(cmd,sizeof cmd,"blur %.4f",5.6*s); break;
    case 7: std::snprintf(cmd,sizeof cmd,"luminance unsharp %.4f,0.76,0 cut 0,255",2.4*s); break;
    case 8: std::snprintf(cmd,sizeof cmd,"sepia"); break;
    case 9: {
      const double sampling = 100.0/std::max(3,(edge+60)/120);
      std::snprintf(cmd,sizeof cmd,"pixelate %.7f,%.7f,100 round 24",sampling,sampling);
      break;
    }
    default: return 1;
  }
  try {
    gmic_list<float> images;
    gmic_list<char> names;
    images.assign(1);
    images(0).assign(w,h,1,3);
    for (int c=0;c<3;c++) for (int i=0;i<n;i++) images(0)._data[i+c*n] = rgba[4*i+c];
    gmic(cmd,images,names,filters,false);
    const bool pair = kind==2 || kind==4;
    const unsigned channels = kind==2 || kind==3 || kind==7 ? 1 : 3;
    if (images._width!=(pair?2u:1u)) return 2;
    for (unsigned i=0;i<images._width;i++) {
      const auto& im=images(i);
      if (im._width!=unsigned(w) || im._height!=unsigned(h) || im._depth!=1 ||
          im._spectrum!=channels || !im._data) return 2;
    }
    const float* a = images(0)._data;
    const float* b = pair ? images(1)._data : nullptr;
    const int d = std::max(1,int(s+.5f));
    const int pitch = std::max(4,int(s*7+.5f));
    for (int y=0;y<h;y++) for (int x=0;x<w;x++) {
      const int p = y*w+x;
      const int X=x0+x, Y=y0+y;
      uint8_t *out=rgba+4*p;
      float r=a[p],g=channels==1?r:a[p+n],bl=channels==1?r:a[p+2*n];
      const float l=.25f*r+.65f*g+.10f*bl;
      if (kind==1 || kind==4 || kind==5) {
        const int left=p-std::min(d,x),right=p+std::min(d,w-1-x);
        const int up=p-w*std::min(d,y),down=p+w*std::min(d,h-1-y);
        const auto lum=[&](int i){return .25f*a[i]+.65f*a[i+n]+.10f*a[i+2*n];};
        const float grad=std::abs(lum(left)-lum(right))+std::abs(lum(up)-lum(down));
        if (kind==1) {
          const float ink=sat((grad-12)/39)*.83f;
          const float shade=(std::floor(l/29+.5f)*29-l)*.85f;
          const auto cel=[&](float v, float base) {
            return (l+(v-l)*1.23f+shade+4)*(1-ink)+base*ink;
          };
          r=cel(r,23); g=cel(g,21); bl=cel(bl,46);
        } else if (kind==4) {
          const float halo=std::abs(l-(.25f*b[p]+.65f*b[p+n]+.1f*b[p+2*n]));
          const float power=sat((grad-8)/60+halo*.022f);
          const float hue=sat(.40f+(r-bl)/120 + (l-120)/360);
          r=12+.15f*r+power*(42+220*hue);
          g=6+.10f*g+power*(248-174*hue);
          bl=38+.24f*bl+power*224;
        } else {
          const float paper=grain(X,Y)*9;
          const float edgeInk=sat(grad/40)*16;
          const float wash=paper-edgeInk+(.3f*(std::floor(l/22+.5f)*22-l));
          r=48+.83f*r+wash; g=41+.82f*g+wash; bl=46+.77f*bl+wash;
        }
      } else if (kind==2) {
        const float pencil=sat((b[p]-l)/(b[p]+22)*3.5f+(255-l)*.00065f);
        const float value=246-pencil*225+grain(X,Y)*(6+pencil*17);
        r=value+5; g=value+3; bl=value;
      } else if (kind==3) {
        const float u=(X+Y)%pitch/float(pitch)-.5f, v=(X-Y+3200*pitch)%pitch/float(pitch)-.5f;
        const float dots=sat((u*u+v*v-(1-l/255)*.34f)*pitch*2+.5f);
        const float t=sat((l-29)/58)*(.16f+.84f*dots);
        r=31+223*t; g=24+223*t; bl=55+181*t;
      } else if (kind==6) {
        const float k=.22f+.44f*sat((l-60)/170);
        const auto screen=[&](float v,float bloom,float tint) {
          return v*.9f + (255-.9f*v)*(bloom/255*k+tint);
        };
        r=screen(out[0],r,.16f);g=screen(out[1],g,.055f);bl=screen(out[2],bl,.15f);
      } else if (kind==7) {
        const float t=sat((l-12)/224);
        r=8+234*t*t;g=24+229*t;bl=61+190*(t*(1.65f-.65f*t));
      } else if (kind==8) {
        const float dust=grain(X,Y)*17;
        r=r*.97f+19+dust;g=g*.96f+13+dust;bl=bl*.89f+24+dust;
      }
      out[0]=byte(r);out[1]=byte(g);out[2]=byte(bl);
    }
    return 0;
  } catch (const gmic_exception& e) {
#ifndef __EMSCRIPTEN__
    std::fprintf(stderr,"%s\n",e.what());
#endif
    return 3;
  } catch (...) {return 4;}
}
