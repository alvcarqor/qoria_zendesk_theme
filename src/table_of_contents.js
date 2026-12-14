/* TABLE OF CONTENTS */
    
document.addEventListener("DOMContentLoaded", function(event) {
    
    if (document.getElementById("tableOfContents")) {

        const headings = Array.from(document.getElementById("main-content").querySelectorAll('h2, h3, h4'));

        if (headings) {
            const tocContainer = document.querySelector(".table-of-contents");
            const tocOuterContainer = document.querySelector(".table-of-contents-container");
            const ul = document.createElement("ul");
            const mobileHeader = document.getElementById("tocHeading");

            ul.classList.add("collapsible-sidebar-body");
            tocContainer.appendChild(ul);
            headings.map((heading, index) => {
                if (heading.classList.contains("no-toc")) {
                    return;
                } else {
                    var id = "";
                    if (heading.id) {
                        id = heading.id;
                    } else {
                        id = heading.innerText.toLowerCase().replaceAll(" ", "_");
                        heading.setAttribute("id", id);
                    }
                    var level = 1;
                    if (heading.tagName == "H2") {
                        level = 1; 
                    } else if (heading.tagName == "H3") {
                        level = 2;
                    } else if (heading.tagName == "H4") {
                        level = 3;
                    }
                    var anchorElement = `<a href="#${id}">${heading.textContent}</a>`;
                    if (index === 0) {
                        anchorElement = `<a href="#${id}" class="toc-level-${level} active current">${heading.textContent}</a>`;
                    } else {
                        anchorElement = `<a href="#${id}" class="toc-level-${level}">${heading.textContent}</a>`;
                    }
                    var keyPointer = `<li>${anchorElement}</li>`;
                    ul.insertAdjacentHTML("beforeend", keyPointer);
                }
            });

            const tocAnchors = tocContainer.querySelectorAll("a");
            // Only headings that have a TOC entry; indexes must match tocAnchors
            const tocHeadings = headings.filter((h) => !h.classList.contains("no-toc"));

            // Scroll-spy: active item = last heading that has reached the top
            // of the viewport (below the sticky header); at page bottom, the last one.
            const SPY_OFFSET = 120;
            let spyTicking = false;
            let spyCurrent = -1;
            const updateActive = () => {
                spyTicking = false;
                if (!tocHeadings.length) return;
                let index = 0;
                tocHeadings.forEach((h, i) => {
                    if (h.getBoundingClientRect().top <= SPY_OFFSET) index = i;
                });
                const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
                if (atBottom && window.scrollY > 0) index = tocHeadings.length - 1;
                if (index === spyCurrent || !tocAnchors[index]) return;
                spyCurrent = index;
                tocAnchors.forEach((tab) => tab.classList.remove("active", "current"));
                tocAnchors[index].classList.add("active", "current");
                mobileHeader.innerText = tocAnchors[index].innerText;
                // Keep the active item visible inside a scrolling TOC (never scrolls the page)
                if (tocContainer.scrollHeight > tocContainer.clientHeight) {
                    const cRect = tocContainer.getBoundingClientRect();
                    const aRect = tocAnchors[index].getBoundingClientRect();
                    if (aRect.top < cRect.top || aRect.bottom > cRect.bottom) {
                        tocContainer.scrollTop += (aRect.top - cRect.top) - (tocContainer.clientHeight - aRect.height) / 2;
                    }
                }
            };
            const requestSpy = () => {
                if (!spyTicking) {
                    spyTicking = true;
                    window.requestAnimationFrame(updateActive);
                }
            };
            window.addEventListener("scroll", requestSpy, { passive: true });
            window.addEventListener("resize", requestSpy);
            window.addEventListener("hashchange", requestSpy);
            updateActive();
            
            document.getElementById("tableOfContents").classList.remove("visibility-hidden");
        }

    }
    
    const stickySidebars = document.getElementsByClassName("sidebar", "sidebar-sticky");

    window.onscroll = function() {
        Array.from(stickySidebars).forEach((sidebar) => {
            if (document.body.scrollTop > 500 || document.documentElement.scrollTop > 500) {
                sidebar.classList.add("sidebar-flush");
            } else {
                sidebar.classList.remove("sidebar-flush");
            }
        });
    };

});

